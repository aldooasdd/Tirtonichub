// Baca/tulis dokumen UI Tirtonic Studio ke database Tirtonichub.
// Alamat dokumen sama seperti versi Firebase (items/{id}, tasks/{id}, members/{email}, ...).

import { randomBytes } from "node:crypto";
import { queueNewItem } from "@/server/push/jobs";
import { queueKatalog } from "@/server/push/katalog";
import { nextEditPending } from "@/server/push/edit-logic";
import { katalogEntersReady } from "@/server/push/katalog-logic";
import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db";
import { makeKey, putObject, multipartStart, multipartPart, multipartFinish, multipartAbort } from "@/server/storage";
import { canRead, canWrite, type Doc, type StudioUser } from "./rules";
import { loadAccess } from "./access";
import * as M from "./map";
import { nextPlanLog } from "./plan-log";
import { cprIdOf, cprYymm, isIdcc, needsBrief, needsCpr, nextQa, qaBlocks, qaAutoSubmit, qaCfgOf, qaReopen, stockAtPublish } from "./cpr";
import { briefBlocks, nextBrief } from "./brief";
import { nextShareTok } from "./share-link";
import { briefCfgOf } from "./brief-master";
import { withKey } from "./lock";
import { taskEvents } from "@/server/automation/events";
import { kickAutomation, outboxCreate } from "@/server/automation/worker";

export class StudioError extends Error {
  constructor(public code: "permission-denied" | "not-found" | "invalid-argument" | "failed-precondition", msg: string) {
    super(msg);
  }
}

const json = (v: unknown) => v as Prisma.InputJsonValue;
export const newId = () => randomBytes(15).toString("base64url");

function parse(path: string): string[] {
  const p = String(path || "").split("/");
  if (p.length < 2 || p.length > 4 || p.some((x) => !x || x.length > 200 || /[\s\\]/.test(x))) throw new StudioError("invalid-argument", "Alamat data tidak valid.");
  return p;
}

async function userByEmail(email: string) {
  return prisma.user.findUnique({ where: { email: email.toLowerCase() }, include: { mediaMember: true, roles: { include: { role: true } } } });
}

/** Isi dokumen tanpa cek izin (dipakai untuk cek aturan & hasil tulis). */
export async function getRaw(path: string): Promise<Doc | null> {
  const [col, id, sub, subId] = parse(path);
  switch (col) {
    case "members": {
      const u = await userByEmail(id);
      if (!u || !u.isActive) return null;
      const boss = u.roles.some((r) => r.role.code === "BOSS");
      if (!u.mediaMember && !boss) return null;
      return M.memberToDoc({ email: u.email, fullName: u.fullName, nickname: u.nickname, createdAt: u.createdAt, boss, m: u.mediaMember });
    }
    case "items": {
      const r = await prisma.mediaItem.findUnique({ where: { id } });
      return r ? M.itemToDoc(r) : null;
    }
    case "photos": {
      const r = await prisma.mediaItem.findUnique({ where: { id }, select: { photoKey: true, updatedAt: true } });
      return r?.photoKey ? { data: "/api/file?key=" + encodeURIComponent(r.photoKey), updatedAt: r.updatedAt.getTime() } : null;
    }
    case "tasks": {
      const r = await prisma.mediaTask.findUnique({ where: { id } });
      return r ? M.taskToDoc(r) : null;
    }
    case "assets": {
      const r = await prisma.mediaAsset.findUnique({ where: { id } });
      return r ? assetToDoc(r, await userNames([r.createdById])) : null;
    }
    case "settings": {
      const r = await prisma.mediaSettings.findUnique({ where: { id: 1 } });
      return r ? M.settingsToDoc(r) : null;
    }
    case "logs": {
      const r = id === "balance" ? await prisma.mediaBalanceLog.findUnique({ where: { id: 1 } }) : null;
      return r ? { entries: r.entries, updatedAt: r.updatedAt.getTime() } : null;
    }
    case "pcal": {
      const u = await prisma.user.findUnique({ where: { email: id.toLowerCase() }, select: { id: true } });
      if (!u) return null;
      if (!sub) {
        const r = await prisma.mediaPcal.findUnique({ where: { userId: u.id } });
        return r ? M.pcalToDoc(r) : null;
      }
      const e = sub === "events" && subId ? await prisma.personalCalEvent.findUnique({ where: { id: subId } }) : null;
      return e && e.userId === u.id ? M.pcalEventToDoc(e) : null;
    }
    default: {
      const r = await prisma.studioDoc.findUnique({ where: { path } });
      return r ? (r.data as Doc) : null;
    }
  }
}

export async function getDoc(u: StudioUser, path: string): Promise<Doc | null> {
  if (!canRead(u, path)) throw new StudioError("permission-denied", "Tidak diizinkan membaca data ini.");
  const d = await getRaw(path);
  const col = path.split("/")[0];
  if (d && (col === "folders" || col === "docs" || col === "assets")) {
    const acc = await loadAccess(u);
    const id = path.split("/")[1];
    const ok = col === "docs" ? acc.docVisible(d) : col === "assets" ? acc.assetVisible(assetRef(d)) : d.custom === true ? acc.folder(id) : true;
    if (!ok) throw new StudioError("permission-denied", "Tidak diizinkan membaca data ini.");
  }
  return d;
}

const assetRef = (d: Doc) => ({ itemId: d.itemId ? String(d.itemId) : null, folderId: d.folderId ? String(d.folderId) : null, createdById: String(d.uploaderId ?? "") });

/** File Konten pribadi: tulis hanya ke folder/catatan/file yang boleh dilihat, dan hanya memindah ke folder yang boleh dilihat. */
async function checkFileAccess(u: StudioUser, col: string, id: string, before: Doc | null, after: Doc | null) {
  const acc = await loadAccess(u);
  const deny = () => {
    throw new StudioError("permission-denied", "Tidak diizinkan: folder ini tidak dibagikan ke Anda.");
  };
  if (col === "assets") {
    if (before && !acc.assetVisible(assetRef(before))) deny();
    return;
  }
  if (col === "docs") {
    if (before && !acc.docVisible(before)) deny();
  } else if (before?.custom === true && !acc.folder(id)) deny();
  const p = after?.parent ? String(after.parent) : "";
  if (p && p !== String(before?.parent ?? "") && !acc.folder(p)) deny();
}

/** set = timpa, update = gabung, delete = hapus. Aturan akses dicek di sini.
 *  Keputusan Creative Review / brief (qaAct, briefAct) untuk kartu yang sama dijalankan bergiliran (lock.ts):
 *  keputusan kedua yang datang bersamaan membaca status terbaru lalu ditolak. */
export async function writeDoc(u: StudioUser, op: "set" | "update" | "delete", path: string, data: Doc | null, opts: { trusted?: boolean } = {}): Promise<Doc | null> {
  if (data && (data.qaAct !== undefined || data.briefAct !== undefined)) return withKey(path, () => writeDocInner(u, op, path, data, opts));
  return writeDocInner(u, op, path, data, opts);
}
async function writeDocInner(u: StudioUser, op: "set" | "update" | "delete", path: string, data: Doc | null, opts: { trusted?: boolean } = {}): Promise<Doc | null> {
  const parts = parse(path);
  const [col, id, sub, subId] = parts;
  const before = await getRaw(path);
  if (op === "update" && !before) throw new StudioError("not-found", "Data tidak ditemukan.");
  const after = op === "delete" ? null : op === "update" ? { ...before, ...(data ?? {}) } : { ...(data ?? {}) };
  if (after) delete after.id;
  // Tautan publik folder (29 Nov 2026): kode tautan dibuat server, tidak bisa dipalsukan/ditebak; matikan = kode dibuang.
  if (after && col === "folders" && !opts.trusted && after.share !== undefined) after.share = nextShareTok(before?.share, after.share);
  // Riwayat jadwal (planLog) milik server: kiriman klien (bisa basi) diganti yang tersimpan sebelum cek aturan.
  if (after && col === "tasks" && !opts.trusted) {
    if (before?.planLog !== undefined) after.planLog = before.planLog;
    else delete after.planLog;
    // Kunci tanggal (14 Nov 2026, permintaan Zaki): Rencana syuting/edit & Deadline Ready kartu yang sudah ada hanya berubah
    // lewat isian manual di Detail kartu (klien mengirim planManual:true). Perubahan lain (mis. tab lama dengan penggeser
    // otomatis versi dulu) dikembalikan ke nilai tersimpan, tanpa menggagalkan isian lain.
    const manual = after.planManual === true;
    delete after.planManual;
    if (before && !manual) {
      for (const k of ["shootPlan", "editPlan", "readyBy", "due"]) {
        if (JSON.stringify(after[k] ?? null) === JSON.stringify(before[k] ?? null)) continue;
        console.warn("[studio] perubahan tanggal otomatis ditolak", id, k, u.name);
        if (before[k] === undefined) delete after[k];
        else after[k] = before[k];
      }
    }
    // antrean WA editor (editNotif) juga milik server
    if (before?.editNotif !== undefined) after.editNotif = before.editNotif;
    else delete after.editNotif;
    // CPR (cpr.ts, brief.ts): Content ID, tanda wajib QA/brief, hasil QA, dan Content Brief milik server.
    // Klien hanya mengirim perintah qaAct / briefAct; kiriman qa/brief langsung diganti nilai tersimpan.
    for (const k of ["cprId", "qaReq", "qa", "briefReq", "brief", "stock0"]) {
      if (before?.[k] !== undefined && before[k] !== "") after[k] = before[k];
      else delete after[k];
    }
    const qaAct = after.qaAct, briefAct = after.briefAct;
    delete after.qaAct;
    delete after.briefAct;
    if (briefAct !== undefined) {
      if (!before) throw new StudioError("invalid-argument", "Brief hanya untuk kartu yang sudah ada.");
      const b = nextBrief(before.brief, briefAct, after, u, briefCfgOf((await getRaw("settings/main"))?.briefCfg));
      if (typeof b === "string") throw new StudioError("permission-denied", "Tidak diizinkan: " + b + ".");
      after.brief = b;
    }
    if (qaAct !== undefined) {
      if (!before) throw new StudioError("invalid-argument", "Creative Review hanya untuk kartu yang sudah ada.");
      const q = nextQa(before.qa, qaAct, after, u, qaCfgOf((await getRaw("settings/main"))?.qaCfg));
      if (typeof q === "string") throw new StudioError("permission-denied", "Tidak diizinkan: " + q + ".");
      after.qa = q;
    } else {
      // file final / info produk berubah setelah QA diajukan atau Approved → QA dibuka kembali
      const r = qaReopen(after.qa, before, after, u.name);
      if (r) after.qa = r;
      // masuk Ready / file final diganti saat Ready → Creative Review diajukan otomatis
      const auto = qaAutoSubmit(before, after, u.name, qaCfgOf((await getRaw("settings/main"))?.qaCfg));
      if (auto) after.qa = auto;
    }
    if (!before && needsCpr(after.type)) {
      after.qaReq = true; // kartu baru: wajib QA Approved sebelum Tayang/Meta
      if (needsBrief(after.type)) after.briefReq = true; // kartu baru: wajib brief disetujui sebelum Produksi
    }
  }
  const why = opts.trusted ? null : canWrite(u, op, path, before, after) ?? (col === "tasks" && after ? qaBlocks(before, after) ?? briefBlocks(before, after) : null); // trusted: hanya skrip impor di server
  if (why) throw new StudioError("permission-denied", "Tidak diizinkan: " + why + ".");
  if (!opts.trusted && (col === "folders" || col === "docs" || col === "assets")) await checkFileAccess(u, col, id, before, after);

  if (!after) {
    await removeDoc(col, id, sub, subId, path);
    await prisma.studioTombstone.upsert({ where: { path }, create: { path }, update: { deletedAt: new Date() } });
    return null;
  }
  switch (col) {
    case "members": {
      const usr = await userByEmail(id);
      if (!usr) throw new StudioError("failed-precondition", "Email " + id + " belum punya akun Tirtonichub. Minta HR membuat akunnya dulu.");
      const row = M.memberFromDoc(after, usr.id);
      const clash = await prisma.mediaMember.findFirst({ where: { code: row.code, NOT: { userId: usr.id } }, select: { userId: true } });
      if (clash) throw new StudioError("failed-precondition", "Kode jobdesk " + row.code + " sudah dipakai anggota lain.");
      const data = { ...row, extra: json(row.extra) };
      await prisma.mediaMember.upsert({ where: { userId: usr.id }, create: { userId: usr.id, ...data }, update: data });
      break;
    }
    case "items": {
      const row = M.itemFromDoc(after);
      const data = { ...row, extra: json(row.extra) };
      await prisma.mediaItem.upsert({ where: { id }, create: { id, ...data, createdById: u.userId }, update: data });
      if (!before && !opts.trusted) await queueNewItem({ id, name: row.name, color: row.color, old: row.old }); // notifikasi Barang masuk
      break;
    }
    case "assets": {
      await prisma.mediaAsset.update({ where: { id }, data: { name: String(after.name).trim().slice(0, 200), color: after.color ? String(after.color) : null, section: after.section ? String(after.section) : null } });
      break;
    }
    case "photos": {
      const m = /^data:image\/(\w+);base64,(.+)$/.exec(String(after.data ?? ""));
      if (!m) throw new StudioError("invalid-argument", "Foto tidak valid.");
      const key = makeKey("barang", m[1] === "jpeg" ? "jpg" : m[1]);
      await putObject(key, Buffer.from(m[2], "base64"), "image/" + m[1]);
      const r = await prisma.mediaItem.updateMany({ where: { id }, data: { photoKey: key } });
      if (!r.count) throw new StudioError("not-found", "Barang untuk foto ini tidak ditemukan.");
      break;
    }
    case "tasks": {
      // Foto katalog: saat dipindah ke Ready langsung Tayang + WA "Foto katalog siap" ke Ridho (queueKatalog, gabung 10 menit, sekali per kartu).
      const ktlDone = katalogEntersReady(before, after);
      if (after.type === "ktl" && after.status === "Ready" && before?.status !== "Ready") {
        const day = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // WIB
        after.status = "Tayang";
        if (!after.postAt) after.postAt = day;
        if (!after.readyAt) after.readyAt = day;
        if (Array.isArray(after.history)) after.history = [...after.history, { at: Date.now(), by: "auto", name: "Otomatis", from: "Ready", to: "Tayang" }].slice(-30);
      }
      // Riwayat jadwal: hanya server yang menulis; kiriman klien diganti catatan tersimpan + perubahan baru (plan-log.ts).
      if (!opts.trusted) {
        const log = nextPlanLog(before?.planLog, before, after, u.name, "studio");
        if (log) after.planLog = log;
        else delete after.planLog;
        // WA + lonceng ke PIC Editing: ditahan 15 menit sejak edit terakhir, dikirim runEditNotif (edit.ts)
        const pend = nextEditPending(before?.editNotif, before, after, u.name, u.code);
        if (pend) after.editNotif = pend;
        else delete after.editNotif;
      }
      // Content ID permanen untuk kartu baru (nomor urut global per bulan, atomik di database)
      if (!before && !opts.trusted && needsCpr(after.type) && !after.cprId) after.cprId = await allocCprId(String(after.type));
      // IDCC: stok awal dicatat sekali saat kartu masuk Tayang (milik server)
      if (!opts.trusted && isIdcc(after.type) && after.status === "Tayang") {
        const it = after.itemId ? await prisma.mediaItem.findUnique({ where: { id: String(after.itemId) }, select: { qty: true } }) : null;
        const st = stockAtPublish(before, after, it?.qty);
        if (st) after.stock0 = st;
      }
      const { row, itemId } = M.taskFromDoc(after);
      const okItem = itemId ? !!(await prisma.mediaItem.findUnique({ where: { id: itemId }, select: { id: true } })) : false;
      const data = { ...row, itemId: okItem ? itemId : null, extra: json(row.extra), history: row.history === undefined ? undefined : json(row.history) } as Prisma.MediaTaskUncheckedCreateInput;
      // Workflow Automation: event bisnis (brief disetujui, review diajukan/diputuskan, deadline/PIC/tahap berubah, tayang)
      // ditulis ke outbox DALAM transaksi yang sama dengan perubahan kartu.
      const evs = opts.trusted ? [] : taskEvents(id, before, after);
      if (evs.length) await prisma.$transaction([prisma.mediaTask.upsert({ where: { id }, create: { ...data, id }, update: data }), outboxCreate(evs)]);
      else await prisma.mediaTask.upsert({ where: { id }, create: { ...data, id }, update: data });
      if (evs.length) kickAutomation();
      if (ktlDone && !opts.trusted) await queueKatalog({ taskId: id, by: u.name, extra: after });
      break;
    }
    case "settings": {
      const r = M.settingsFromDoc(after);
      const data = { ...r, jobdesk: r.jobdesk === undefined ? undefined : json(r.jobdesk), extra: json(r.extra) };
      await prisma.mediaSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      break;
    }
    case "logs": {
      if (id !== "balance") throw new StudioError("invalid-argument", "Log tidak dikenal.");
      const entries = json(Array.isArray(after.entries) ? after.entries : []);
      await prisma.mediaBalanceLog.upsert({ where: { id: 1 }, create: { id: 1, entries }, update: { entries } });
      break;
    }
    case "pcal": {
      const usr = await prisma.user.findUnique({ where: { email: id.toLowerCase() }, select: { id: true } });
      if (!usr) throw new StudioError("not-found", "Akun tidak ditemukan.");
      if (!sub) {
        const data = { color: String(after.color || "lime"), notes: after.notes ? String(after.notes) : null };
        await prisma.mediaPcal.upsert({ where: { userId: usr.id }, create: { userId: usr.id, ...data }, update: data });
      } else {
        const data = M.pcalEventFromDoc(after);
        await prisma.personalCalEvent.upsert({ where: { id: subId }, create: { id: subId, userId: usr.id, ...data }, update: data });
      }
      break;
    }
    default: {
      // gambar besar (mis. latar login) disimpan di storage, dokumen cukup menyimpan alamatnya
      for (const [k, v] of Object.entries(after)) {
        const m = typeof v === "string" && v.length > 50_000 ? /^data:image\/(\w+);base64,(.+)$/.exec(v) : null;
        if (m) {
          const key = makeKey("studio", m[1] === "jpeg" ? "jpg" : m[1]);
          await putObject(key, Buffer.from(m[2], "base64"), "image/" + m[1]);
          after[k] = "/api/file?key=" + encodeURIComponent(key);
        }
      }
      await prisma.studioDoc.upsert({ where: { path }, create: { path, coll: col, data: json(after) }, update: { data: json(after) } });
    }
  }
  await prisma.studioTombstone.deleteMany({ where: { path } });
  return getRaw(path);
}

/** Nomor Content ID berikutnya: satu perintah SQL atomik, aman bila dua orang membuat kartu bersamaan. Nomor tidak pernah dipakai ulang. */
async function allocCprId(type: string): Promise<string> {
  const yymm = cprYymm();
  const r = await prisma.$queryRaw<{ last: number }[]>`INSERT INTO "CprCounter" ("month", "last") VALUES (${yymm}, 1) ON CONFLICT ("month") DO UPDATE SET "last" = "CprCounter"."last" + 1 RETURNING "last"`;
  return cprIdOf(type, yymm, Number(r[0].last));
}

async function removeDoc(col: string, id: string, sub: string | undefined, subId: string | undefined, path: string) {
  switch (col) {
    case "members": {
      const usr = await userByEmail(id);
      if (usr) await prisma.mediaMember.deleteMany({ where: { userId: usr.id } });
      return;
    }
    case "items":
      await prisma.mediaItem.deleteMany({ where: { id } });
      return;
    case "photos":
      await prisma.mediaItem.updateMany({ where: { id }, data: { photoKey: null } });
      return;
    case "assets":
      await prisma.mediaAsset.deleteMany({ where: { id } }); // ponytail: objek di storage dibiarkan (kunci acak, tak tertaut lagi)
      return;
    case "tasks":
      await prisma.mediaTask.deleteMany({ where: { id } });
      return;
    case "settings":
      await prisma.mediaSettings.deleteMany({ where: { id: 1 } });
      return;
    case "logs":
      await prisma.mediaBalanceLog.deleteMany({ where: { id: 1 } });
      return;
    case "pcal":
      if (sub === "events" && subId) await prisma.personalCalEvent.deleteMany({ where: { id: subId } });
      return;
    default:
      await prisma.studioDoc.deleteMany({ where: { path } });
  }
}

/** Semua dokumen yang boleh dibaca user dan berubah sejak `since` (0 = semua). Foto besar tidak ikut (diambil saat dibuka). */
export async function changes(u: StudioUser, since: number) {
  const gt = new Date(Math.max(0, since - 2000)); // tumpang-tindih 2 detik supaya tidak ada yang terlewat
  const docs: Record<string, Doc> = {};
  const [items, tasks, settings, log, misc, pcal, events, tombs, assets] = await Promise.all([
    prisma.mediaItem.findMany({ where: { updatedAt: { gt } } }),
    prisma.mediaTask.findMany({ where: { updatedAt: { gt } } }),
    prisma.mediaSettings.findFirst({ where: { id: 1, updatedAt: { gt } } }),
    prisma.mediaBalanceLog.findFirst({ where: { id: 1, updatedAt: { gt } } }),
    prisma.studioDoc.findMany({ where: { updatedAt: { gt } } }),
    prisma.mediaPcal.findFirst({ where: { userId: u.userId, updatedAt: { gt } } }),
    prisma.personalCalEvent.findMany({ where: { userId: u.userId, updatedAt: { gt } } }),
    since ? prisma.studioTombstone.findMany({ where: { deletedAt: { gt } } }) : Promise.resolve([]),
    prisma.mediaAsset.findMany({ where: { updatedAt: { gt } } }),
  ]);
  const names = await userNames(assets.map((a) => a.createdById));
  // File Konten pribadi: folder buatan sendiri, catatan, dan file hanya untuk yang berhak; yang tidak berhak lagi dihapus dari layar
  const gone: string[] = [];
  const acc = assets.length || misc.some((r) => r.coll === "folders" || r.coll === "docs") ? await loadAccess(u) : null;
  for (const a of assets) {
    if (acc!.assetVisible(a)) docs["assets/" + a.id] = assetToDoc(a, names);
    else gone.push("assets/" + a.id);
  }
  for (const r of items) docs["items/" + r.id] = M.itemToDoc(r);
  for (const r of tasks) docs["tasks/" + r.id] = M.taskToDoc(r);
  if (settings) docs["settings/main"] = M.settingsToDoc(settings);
  if (log) docs["logs/balance"] = { entries: log.entries, updatedAt: log.updatedAt.getTime() };
  for (const r of misc) {
    if (!canRead(u, r.path)) continue;
    const d = r.data as Doc;
    const ok = r.coll === "docs" ? acc!.docVisible(d) : r.coll === "folders" && d?.custom === true ? acc!.folder(r.path.slice("folders/".length)) : true;
    if (ok) docs[r.path] = d;
    else gone.push(r.path);
  }
  if (pcal) docs["pcal/" + u.email] = M.pcalToDoc(pcal);
  for (const e of events) docs["pcal/" + u.email + "/events/" + e.id] = M.pcalEventToDoc(e);

  const users = await prisma.user.findMany({
    where: { isActive: true, ...(u.full ? {} : { id: u.userId }), OR: [{ updatedAt: { gt } }, { mediaMember: { updatedAt: { gt } } }] },
    include: { mediaMember: true, roles: { include: { role: true } } },
  });
  for (const usr of users) {
    const boss = usr.roles.some((r) => r.role.code === "BOSS");
    if (!usr.mediaMember && !boss) continue;
    docs["members/" + usr.email] = M.memberToDoc({ email: usr.email, fullName: usr.fullName, nickname: usr.nickname, createdAt: usr.createdAt, boss, m: usr.mediaMember });
  }
  const deleted = tombs.map((t) => t.path).filter((p) => canRead(u, p) && !docs[p]).concat(gone);
  return { docs, deleted };
}

// ---------- file hasil konten (MediaAsset) ----------
type AssetRow = { id: string; itemId: string | null; folderId: string | null; name: string; key: string; mime: string; size: number; section: string | null; taskId: string | null; color: string | null; createdById: string; createdAt: Date; updatedAt: Date };
async function userNames(ids: string[]) {
  const us = ids.length ? await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, fullName: true, nickname: true } }) : [];
  return new Map(us.map((u) => [u.id, u.nickname || u.fullName]));
}
function assetToDoc(a: AssetRow, names: Map<string, string>): Doc {
  return { itemId: a.itemId ?? "", folderId: a.folderId ?? "", name: a.name, url: "/api/file?key=" + encodeURIComponent(a.key), mime: a.mime, size: a.size, section: a.section ?? "", taskId: a.taskId ?? "", color: a.color ?? "", uploaderId: a.createdById, uploader: names.get(a.createdById) ?? "", createdAt: a.createdAt.getTime(), updatedAt: a.updatedAt.getTime() };
}

// ---------- unggah bertahap File Konten (semua anggota Media; maks 5 GB per file) ----------
export const MAX_BIG = 5 * 1024 * 1024 * 1024;
export const PART_SIZE = 16 * 1024 * 1024;
type Pending = { key: string; s3: string; itemId: string | null; folderId?: string | null; name: string; mime: string; size: number; section: string | null; taskId: string | null; userId: string; parts: { n: number; etag: string }[] };
const pendingPath = (id: string) => "uploads/" + id;
async function getPending(u: StudioUser, id: string) {
  const r = await prisma.studioDoc.findUnique({ where: { path: pendingPath(id) } });
  const p = r?.data as Pending | undefined;
  if (!p || p.userId !== u.userId) throw new StudioError("not-found", "Unggahan tidak ditemukan. Ulangi unggah.");
  return p;
}
export async function bigStart(u: StudioUser, b: { itemId?: string; folderId?: string; name?: string; mime?: string; size?: number; section?: string; taskId?: string }) {
  // file masuk ke folder barang (itemId) atau folder buatan sendiri (folderId)
  // keduanya kosong = file di halaman utama File Konten
  const folderId = b.folderId ? String(b.folderId).slice(0, 60) : null;
  const itemId = folderId || !b.itemId ? null : String(b.itemId);
  if (folderId) {
    const f = await prisma.studioDoc.findUnique({ where: { path: "folders/" + folderId }, select: { data: true } });
    if (!f || (f.data as Doc | null)?.custom !== true) throw new StudioError("not-found", "Folder tidak ditemukan.");
  } else if (itemId && !(await prisma.mediaItem.findUnique({ where: { id: itemId }, select: { id: true } }))) throw new StudioError("not-found", "Barang tidak ditemukan.");
  if ((folderId || itemId) && !(await loadAccess(u)).folder((folderId || itemId)!)) throw new StudioError("permission-denied", "Folder ini tidak dibagikan ke Anda.");
  const size = Number(b.size) || 0;
  if (size <= 0 || size > MAX_BIG) throw new StudioError("invalid-argument", "Ukuran file maksimal 5 GB.");
  const name = String(b.name ?? "file").trim().replace(/[\\/]/g, "-").slice(0, 200) || "file";
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin" : "bin";
  const mime = String(b.mime || "application/octet-stream").slice(0, 100);
  const key = makeKey("hasil", ext);
  const s3 = await multipartStart(key, mime);
  const id = newId();
  const p: Pending = { key, s3, itemId, folderId, name, mime, size, section: b.section ? String(b.section).slice(0, 20) : null, taskId: b.taskId ? String(b.taskId).slice(0, 60) : null, userId: u.userId, parts: [] };
  await prisma.studioDoc.create({ data: { path: pendingPath(id), coll: "uploads", data: json(p) } });
  return { id, partSize: PART_SIZE };
}
export async function bigPart(u: StudioUser, id: string, n: number, body: Buffer) {
  const p = await getPending(u, id);
  if (!Number.isInteger(n) || n < 1 || n > 10000 || body.length > PART_SIZE + 1024) throw new StudioError("invalid-argument", "Potongan file tidak valid.");
  const etag = await multipartPart(p.key, p.s3, n, body);
  p.parts = p.parts.filter((x) => x.n !== n).concat({ n, etag });
  await prisma.studioDoc.update({ where: { path: pendingPath(id) }, data: { data: json(p) } });
  return { ok: true };
}
export async function bigFinish(u: StudioUser, id: string) {
  const p = await getPending(u, id);
  await multipartFinish(p.key, p.s3, p.parts);
  const a = await prisma.mediaAsset.create({ data: { itemId: p.itemId, folderId: p.folderId ?? null, name: p.name, key: p.key, mime: p.mime, size: p.size, section: p.itemId ? p.section : null, taskId: p.taskId, createdById: u.userId } });
  await prisma.studioDoc.delete({ where: { path: pendingPath(id) } });
  return { path: "assets/" + a.id, doc: assetToDoc(a, await userNames([u.userId])) };
}
export async function bigAbort(u: StudioUser, id: string) {
  const p = await getPending(u, id).catch(() => null);
  if (!p) return;
  await multipartAbort(p.key, p.s3);
  await prisma.studioDoc.delete({ where: { path: pendingPath(id) } });
}

/** Unggah file hasil konten: admin/Admin 2, atau anggota yang punya tugas di barang itu. */
export async function uploadAsset(u: StudioUser, itemId: string, file: File) {
  const item = await prisma.mediaItem.findUnique({ where: { id: itemId }, select: { id: true } });
  if (!item) throw new StudioError("not-found", "Barang tidak ditemukan.");
  if (!u.staff) {
    const mine = await prisma.mediaTask.count({ where: { itemId, OR: [{ producer: u.code }, { editor: u.code }, { talent: u.code }, { script: u.code }] } });
    if (!u.code || !mine) throw new StudioError("permission-denied", "Hanya admin atau tim yang mengerjakan barang ini yang bisa mengunggah.");
  }
  if (file.size > MAX_UPLOAD) throw new StudioError("invalid-argument", "File terlalu besar (maks " + Math.round(MAX_UPLOAD / 1048576) + " MB). Kecilkan dulu atau simpan di Google Drive.");
  const ext = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin" : "bin";
  const key = makeKey("hasil", ext);
  await putObject(key, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream");
  const a = await prisma.mediaAsset.create({ data: { itemId, name: file.name.slice(0, 200) || "file", key, mime: file.type || "application/octet-stream", size: file.size, createdById: u.userId } });
  return { path: "assets/" + a.id, doc: assetToDoc(a, await userNames([u.userId])) };
}
/** Foto sampul barang (acuan kartu & folder Hasil Konten): disimpan apa adanya, maks 5 MB. Admin/Admin 2. */
export const MAX_COVER = 5 * 1024 * 1024;
const COVER_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export async function uploadCover(u: StudioUser, itemId: string, file: File) {
  if (!u.staff) throw new StudioError("permission-denied", "Hanya admin yang bisa mengganti foto barang.");
  const ext = COVER_TYPES[file.type];
  if (!ext) throw new StudioError("invalid-argument", "Foto harus JPG, PNG, atau WEBP.");
  if (file.size > MAX_COVER) throw new StudioError("invalid-argument", "Foto sampul maksimal 5 MB.");
  const key = makeKey("barang", ext);
  await putObject(key, Buffer.from(await file.arrayBuffer()), file.type);
  const r = await prisma.mediaItem.updateMany({ where: { id: itemId }, data: { photoKey: key } });
  if (!r.count) throw new StudioError("not-found", "Barang tidak ditemukan.");
  return { path: "items/" + itemId, doc: await getRaw("items/" + itemId) };
}
// Cloudflare Tunnel menolak permintaan > 100 MB; sisakan ruang untuk header multipart.
export const MAX_UPLOAD = 95 * 1024 * 1024;

/** Kunci penyeimbang otomatis (satu perangkat saja yang menulis dalam satu waktu). */
export async function acquire(u: StudioUser, path: string, holder: string, ttlMs: number) {
  if (!path.startsWith("locks/") || !u.staff) throw new StudioError("permission-denied", "Tidak diizinkan.");
  return prisma.$transaction(async (tx) => {
    const r = await tx.studioDoc.findUnique({ where: { path } });
    const d = (r?.data ?? {}) as { holder?: string; expiresAt?: number };
    const now = Date.now();
    if (d.holder && d.holder !== holder && (d.expiresAt ?? 0) > now) return { acquired: false };
    const data = json({ holder, expiresAt: now + Math.min(Math.max(ttlMs || 30000, 1000), 120000) });
    await tx.studioDoc.upsert({ where: { path }, create: { path, coll: "locks", data }, update: { data } });
    return { acquired: true };
  });
}
