"use client";

import QRCode from "qrcode";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Keyboard, LogOut, Menu, Minus, Plus, Printer, ScanBarcode, Trash2, UserRound, X } from "lucide-react";
import { pickSource, type BranchStock } from "@/lib/pos-source";
import { AKUN_METODE, DEBIT_KASIR, KREDIT_KASIR, TRANSFER_KASIR } from "@/lib/rekening";
import { ACE_RP, MIN_POIN, poinMaks, ALASAN_DISKON, IG_STRUK, SLOGAN_STRUK, WA_ADMIN, DISKON_BEBAS, DISKON_PILIHAN, KATEGORI, SARAN, alamatPendek, bagiSplit, linkRiwayat, fmtQty, hitung, kategori, langkahQty, nilaiBaris, type Promo } from "@/lib/pos-rules";
import { keBase64, strukEscpos } from "@/lib/struk-escpos";
import { antrian, nomorOffline, simpanAntrian, type Antrian } from "@/lib/pos-offline";
import { DISPLAY_CHANNEL, QrisView, type DisplayMsg } from "@/components/pos/customer-display";
import {
  posCatalog, posCekSetuju, posInfo, posLogout, posLookup, posMember, posMintaDiskon, posMintaRetur, posNota, posNotaTerakhir,
  posAmbilCari, posAmbilSerah, posQris, posQrisCek, posSave, posTags, posTutupShift,
  type PosCatalog, type PosCatalogItem, type PosProduct, type PosSaleResult,
  posBukaLaci, posMintaLaci, posNotaOnline, posNotaOnlineCetak, posIsiHarga, posMintaBarang, posPermintaanCabang, posAfterSales, posAfterSalesTerima,
} from "@/server/actions/pos";
import { SubmitButton } from "@/components/ui/submit-button";

type User = { id: string; name: string; role: string };
type Line = PosProduct & { qty: number; stocks: BranchStock[]; from: string | null; tie: string[] | null; manual: boolean; epcs: string[]; note?: string }; // epcs = stiker RFID yang di-scan; note = keterangan per barang
type Addable = PosProduct & { stocks?: BranchStock[]; epc?: string };
type Disc = { pct: number; reason: string; approvalId?: string; status: "OK" | "MENUNGGU"; rp?: number }; // rp = harga khusus (potongan Rp)
type Order = { cart: Line[]; phone: string; customer: string; disc: Disc | null; pakaiPoin?: boolean; at?: number; qris?: Qris; cid?: string }; // at/qris/cid = saat ditahan (QRIS yang sudah dibuat ikut ditahan)
type Info = Awaited<ReturnType<typeof posInfo>>;
type Member = Awaited<ReturnType<typeof posMember>>;
type Qris = { id: string; url: string; amount: number; status: string };
type StrukData = { label?: string; notaNo: string; soldAt: string; cashier: string; sales: string; phone?: string | null; points?: number; lines: { name: string; qty: number; price: number; note?: string | null }[]; sub: number; potong: number; total: number; pays: { method: string; amount: number }[]; paid: number; change: number };
// EPC stiker UHF = hex 24–32 huruf; barcode lebih pendek.
const isTag = (v: string) => /^[0-9A-F]{24,32}$/i.test(v);
// Sumber stok dihitung ulang tiap qty berubah, kecuali kasir sudah memilih sendiri.
const withSource = (l: Line): Line => (l.manual ? l : { ...l, ...pickSource(l.stocks, l.qty) });
type Flash = { ok: boolean; title: string; sub: string } | null;

const rp = (n: number) => "Rp " + n.toLocaleString("id-ID");
const initials = (s: string) => s.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
const METHODS = ["Tunai", "Debit", "Kartu Kredit", "Transfer", "QRIS", "Website", "Split"] as const; // Website = dibayar lewat checkout tirtonic.com (Midtrans web)
// Metode yang wajib pilih bank/rekening: EDC bank (Debit & Kartu Kredit) dan Transfer (rekening Yupie).
const PILIHAN: Partial<Record<string, string[]>> = { Debit: DEBIT_KASIR, "Kartu Kredit": KREDIT_KASIR, Transfer: TRANSFER_KASIR };
type Method = (typeof METHODS)[number];
const OPSI_SPLIT = ["Tunai", ...DEBIT_KASIR, ...KREDIT_KASIR, ...TRANSFER_KASIR, "QRIS", "Website"];
const labelMetode = (m: string) => (m.startsWith("Transfer ") && AKUN_METODE[m] ? `Transfer ke ${AKUN_METODE[m]}` : m.startsWith("Kredit ") ? `Kartu Kredit ${m.slice(7)}` : m);
type Baris = { method: string; amount: number; qris?: Qris }; // Split: satu baris pembayaran
const kosong = (): Order => ({ cart: [], phone: "", customer: "", disc: null });
const baseName = (p: PosCatalogItem) => (p.variant && p.name.endsWith(` - ${p.variant}`) ? p.name.slice(0, -(p.variant.length + 3)) : p.name);

function beep(ok: boolean) {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < (ok ? 1 : 2); i++) {
      const o = ctx.createOscillator();
      o.frequency.value = ok ? 1200 : 300;
      o.connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.12);
    }
  } catch {}
}

export function PosApp({ branch, users, versi }: { branch: { id: string; name: string; address?: string | null }; users: User[]; versi: string }) {
  const router = useRouter();
  const cat = useCatalog();
  const [user, setUser] = useState<User | null>(null);
  const [stage, setStage] = useState<"sale" | "pay" | "done">("sale");
  const [order, setOrder] = useState<Order>(kosong);
  const [held, setHeld] = useState<Order[]>([]);
  const TAHAN = `pos:tahan:${branch.id}`;
  const [method, setMethod] = useState<Method>("Tunai");
  const [rows, setRows] = useState<Baris[]>([]); // Split
  const [rek, setRek] = useState(TRANSFER_KASIR[0]); // Debit/Kartu Kredit/Transfer: bank EDC / rekening tujuan dipilih kasir (metode lengkap, mis. "Kredit BCA")
  const [paid, setPaid] = useState(0);
  const [qris, setQris] = useState<Qris | null>(null);
  const [result, setResult] = useState<(StrukData & { points: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [member, setMember] = useState<Member>(null);
  const [modal, setModal] = useState<"diskon" | "retur" | "cetak" | "shift" | "po" | "senar" | "online" | "antrian" | "laci" | "minta" | "as" | null>(null);
  const [online, setOnline] = useState<Awaited<ReturnType<typeof posNotaOnline>>>([]);
  // Nota pesanan online (reply nama cabang di grup WA): cek tiap menit.
  useEffect(() => {
    const ambil = () => posNotaOnline().then(setOnline).catch(() => {});
    ambil();
    const h = setInterval(ambil, 60_000);
    return () => clearInterval(h);
  }, []);
  const onlineBaru = online.filter((o) => !o.notaAt).length;
  const [menu, setMenu] = useState(false);
  const [reprint, setReprint] = useState<StrukData | null>(null);
  const [pending, start] = useTransition();
  const { cart, phone, customer, disc } = order;
  const set = (p: Partial<Order>) => setOrder((o) => ({ ...o, ...p }));
  const setCart = (f: (c: Line[]) => Line[]) => setOrder((o) => ({ ...o, cart: f(o.cart) }));

  // promo disimpan di perangkat supaya total saat offline sama dengan hitungan server
  const promos: Promo[] = useMemo(() => {
    if (info?.promos) {
      try { localStorage.setItem("pos:promo", JSON.stringify(info.promos)); } catch {}
      return info.promos;
    }
    try { return JSON.parse(localStorage.getItem("pos:promo") ?? "[]") as Promo[]; } catch { return []; }
  }, [info]);
  // Sudah deploy versi baru → muat ulang saat kasir kosong (halaman lama ditolak server: nota/QRIS gagal tersimpan).
  // Antrean offline tersimpan di perangkat → terkirim setelah muat ulang.
  const kosongRef = useRef(true);
  kosongRef.current = stage === "sale" && cart.length === 0 && !modal; // pesanan ditahan tersimpan di perangkat → aman dimuat ulang
  useEffect(() => {
    const h = setInterval(async () => {
      const v = await fetch("/api/versi", { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
      if (v && v !== versi && kosongRef.current) location.reload();
    }, 30_000);
    return () => clearInterval(h);
  }, [versi]);
  const cid = useRef(""); // id transaksi (dibuat saat masuk bayar): kirim ulang → server tidak bikin nota dobel
  // QRIS yang sedang ditunggu disimpan di perangkat: halaman termuat ulang (apa pun sebabnya) → kasir, keranjang &
  // QRIS kembali ke layar bayar, cek lunas lanjut, nota tetap tersimpan.
  const pulihRef = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const s = JSON.parse(localStorage.getItem("pos:qris") ?? "null") as { at: number; userId: string; order: Order; qris: Qris; cid: string } | null;
        const u = s && Date.now() - s.at < 30 * 60_000 ? users.find((x) => x.id === s.userId) : undefined;
        if (s && u) {
          setUser(u);
          setOrder(s.order);
          setMethod("QRIS");
          setQris({ ...s.qris, status: "PENDING" }); // cek ulang → sudah lunas = nota langsung tersimpan
          cid.current = s.cid;
          setStage("pay");
        }
      } catch {}
      try { setHeld(JSON.parse(localStorage.getItem(TAHAN) ?? "[]") as Order[]); } catch {}
      pulihRef.current = true;
    }, 0);
    return () => clearTimeout(t);
  }, [users, TAHAN]);
  useEffect(() => {
    if (!pulihRef.current) return;
    if (stage === "pay" && method === "QRIS" && qris && user) localStorage.setItem("pos:qris", JSON.stringify({ at: Date.now(), userId: user.id, order, qris, cid: cid.current }));
    else localStorage.removeItem("pos:qris");
  }, [stage, method, qris, order, user]);
  // Pesanan ditahan disimpan di perangkat (per cabang): aman saat app dimuat ulang / iMin restart / ganti kasir.
  // ponytail: hanya di iMin ini; simpan di server kalau perlu dibuka dari iMin lain.
  useEffect(() => {
    if (pulihRef.current) localStorage.setItem(TAHAN, JSON.stringify(held));
  }, [held, TAHAN]);
  // Antrean transaksi offline: dikirim ulang tiap 20 detik sampai server terhubung lagi.
  const [tunda, setTunda] = useState<Antrian<Parameters<typeof posSave>[0]>[]>([]);
  useEffect(() => {
    const muat = () => setTunda(antrian());
    muat();
    let jalan = false;
    const kirim = async () => {
      const list = antrian<Parameters<typeof posSave>[0]>();
      if (jalan || !list.length) return;
      jalan = true;
      try {
        for (const a of list) {
          let r: PosSaleResult;
          try {
            r = await posSave(a.input);
          } catch {
            break; // server masih mati → coba lagi nanti
          }
          const sisa = antrian<Parameters<typeof posSave>[0]>();
          simpanAntrian(r.ok ? sisa.filter((x) => x.clientId !== a.clientId) : sisa.map((x) => (x.clientId === a.clientId ? { ...x, error: r.message ?? "Gagal" } : x)));
        }
      } finally {
        jalan = false;
      }
    };
    window.addEventListener("pos-antrian", muat);
    window.addEventListener("online", kirim);
    const h = setInterval(kirim, 20_000);
    void kirim();
    return () => { window.removeEventListener("pos-antrian", muat); window.removeEventListener("online", kirim); clearInterval(h); };
  }, []);
  const t = hitung(cart.map((l) => ({ sku: l.sku, price: l.price, qty: l.qty, name: l.name })), promos, disc?.status === "OK" ? disc.pct : 0, disc?.status === "OK" ? disc.rp ?? 0 : 0);
  // Ace Points: kasir tanya pelanggan; dipakai = semua saldo sekaligus (maks. sebesar total).
  const poin = order.pakaiPoin && member ? poinMaks(member.balance, t.total) : 0;
  const total = t.total - poin * ACE_RP;

  // Header kasir: penjualan saya + terlaris + promo (muat ulang tiap ganti pengguna / selesai transaksi).
  const doneNota = result?.notaNo;
  useEffect(() => {
    if (user) posInfo(user.id).then(setInfo).catch(() => {});
  }, [user, doneNota]);

  // Member dari nomor WA (ditunda 500 ms).
  useEffect(() => {
    const d = phone.replace(/\D/g, "");
    const h = setTimeout(() => {
      if (d.length < 10) return setMember(null);
      posMember(d)
        .then((m) => {
          setMember(m);
          if (m?.name) setOrder((o) => (o.customer ? o : { ...o, customer: m.name! }));
        })
        .catch(() => {});
    }, 500);
    return () => clearTimeout(h);
  }, [phone]);

  /** Menu Buka laci: IZIN_LACI → minta izin Owner via WA; selain itu langsung buka + dicatat. */
  function bukaLaciMenu() {
    if (IZIN_LACI) return setModal("laci");
    if (!posNative()?.bukaLaci) return setError("Laci hanya bisa dibuka dari APK Tirtonic POS di iMin.");
    posNative()?.bukaLaci?.();
    void posBukaLaci(user!.id);
  }

  // Menunggu balasan "setuju" Owner untuk diskon.
  const waitId = disc?.status === "MENUNGGU" ? disc.approvalId : undefined;
  useEffect(() => {
    if (!waitId) return;
    const h = setInterval(async () => {
      const s = await posCekSetuju(waitId).catch(() => "");
      if (s === "SETUJU") setOrder((o) => (o.disc?.approvalId === waitId ? { ...o, disc: { ...o.disc, status: "OK" } } : o));
      else if (s === "TOLAK" || s === "KEDALUWARSA" || s === "TIDAK_ADA") {
        setOrder((o) => (o.disc?.approvalId === waitId ? { ...o, disc: null } : o));
        setError(s === "TOLAK" ? "Diskon ditolak Owner." : "Permintaan diskon kedaluwarsa.");
      }
    }, 3000);
    return () => clearInterval(h);
  }, [waitId]);

  // QRIS: cek lunas tiap 3 detik → otomatis simpan nota.
  const payRef = useRef<() => void>(() => {});
  const qrisWait = qris?.status === "PENDING" ? qris.id : undefined;
  useEffect(() => {
    if (!qrisWait) return;
    const h = setInterval(async () => {
      const s = await posQrisCek(qrisWait).catch(() => "PENDING");
      if (s === "PENDING") return;
      setQris((q) => (q?.id === qrisWait ? { ...q, status: s } : q));
      if (s === "PAID") payRef.current();
      else setError("QRIS kedaluwarsa — buat ulang.");
    }, 3000);
    return () => clearInterval(h);
  }, [qrisWait]);

  // Split: QRIS per baris, cek lunas tiap 3 detik (nota disimpan manual lewat Lunas setelah semua lunas).
  const qrisSplit = rows.flatMap((r) => (r.qris?.status === "PENDING" ? [r.qris.id] : [])).join(",");
  useEffect(() => {
    if (!qrisSplit) return;
    const h = setInterval(async () => {
      for (const id of qrisSplit.split(",")) {
        const s = await posQrisCek(id).catch(() => "PENDING");
        if (s === "PENDING") continue;
        setRows((rs) => rs.map((r) => (r.qris?.id === id ? { ...r, qris: { ...r.qris, status: s } } : r)));
        if (s !== "PAID") setError("QRIS kedaluwarsa — buat ulang.");
      }
    }, 3000);
    return () => clearInterval(h);
  }, [qrisSplit]);

  // Layar depan (/pos/layar) ikut isi keranjang lewat BroadcastChannel di perangkat yang sama.
  useEffect(() => {
    let m: DisplayMsg = { type: "idle" };
    if (stage === "done" && result) m = { type: "done", total: result.total, change: result.change };
    else if (stage === "pay" && method === "QRIS" && qris?.status === "PENDING") m = { type: "qris", url: qris.url, total: qris.amount };
    else if (stage === "pay" && method === "Split" && rows.some((r) => r.qris?.status === "PENDING")) {
      const q = rows.find((r) => r.qris?.status === "PENDING")!.qris!;
      m = { type: "qris", url: q.url, total: q.amount };
    }
    else if (cart.length && user)
      m = { type: "cart", lines: cart.map((l) => ({ name: l.name, qty: l.qty, total: nilaiBaris(l.price, l.qty) })), subtotal: t.sub, discount: t.promo + t.diskon, poin: poin * ACE_RP, total, sales: user.name, pelanggan: member?.name ?? (phone.replace(/\D/g, "").length >= 10 ? phone : null), member: member ? { tier: member.tier, balance: member.balance } : null };
    try {
      const ch = new BroadcastChannel(DISPLAY_CHANNEL);
      ch.postMessage(m);
      ch.close();
    } catch {}
  }, [cart, t.sub, t.promo, t.diskon, poin, total, stage, result, user, method, qris, rows, member, phone]);

  // Cetak ulang struk setelah datanya tampil.
  useEffect(() => {
    if (!reprint) return;
    const h = setTimeout(cetakStruk, 100);
    return () => clearTimeout(h);
  }, [reprint]);

  // Struk tidak tercetak otomatis setelah Lunas: kasir tekan tombol Print.
  // Pintasan: / cari · F2 diskon · F4 bayar · F8 tahan.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyRef.current = (e) => {
      if (modal || stage !== "sale" || !user) return;
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (e.key === "/" && tag !== "input") {
        e.preventDefault();
        document.getElementById("pos-cari")?.focus();
      } else if (e.key === "F2" && cart.length) {
        e.preventDefault();
        setModal("diskon");
      } else if (e.key === "F4") {
        e.preventDefault();
        toPay();
      } else if (e.key === "F8") {
        e.preventDefault();
        hold();
      }
    };
    payRef.current = pay;
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => keyRef.current(e);
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, []);

  function reset() {
    setOrder(kosong()); // pesanan ditahan dibuka lewat chip-nya (QRIS-nya ikut dipulihkan)
    setMethod("Tunai");
    setPaid(0);
    setQris(null);
    setRows([]);
    setResult(null);
    setError(null);
    setStage("sale");
  }

  function hold() {
    if (!cart.length) return;
    // Di tahap bayar: QRIS yang sudah dibuat ikut ditahan (dibuka lagi → cek lunas dulu, tidak bayar dobel).
    const q = stage === "pay" && method === "QRIS" && qris?.status === "PENDING" ? { qris, cid: cid.current } : {};
    setHeld((h) => [...h, { ...order, at: Date.now(), ...q }]);
    setOrder(kosong());
    setQris(null);
    setError(null);
    setStage("sale");
  }
  function resume(i: number) {
    const { qris: q, cid: c, at: _at, ...o } = held[i];
    void _at;
    setHeld((h) => [...h.filter((_, k) => k !== i), ...(cart.length ? [{ ...order, at: Date.now() }] : [])]);
    setOrder(o);
    if (q && c) {
      cid.current = c;
      setMethod("QRIS");
      setQris({ ...q, status: "PENDING" });
      setPaid(0);
      setRows([]);
      setError(null);
      setStage("pay");
    }
  }

  const needPick = cart.some((l) => l.tie);
  const ready = cart.length > 0 && phone.replace(/\D/g, "").length >= 10 && !needPick && disc?.status !== "MENUNGGU";
  function toPay() {
    if (!ready) return;
    setPaid(0);
    setQris(null);
    setRows([]);
    setError(null);
    cid.current = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setStage("pay");
  }

  if (!user) return <PickUser branch={branch} users={users} onPick={setUser} onLogout={() => start(async () => { await posLogout(); router.refresh(); })} />;

  /** false = tak masuk keranjang (harga belum ada). */
  function add(p: Addable): boolean {
    if (p.price <= 0 && !p.sku.startsWith("JASA-")) return false; // harga belum dari Accurate → tak bisa dijual
    setCart((c) => {
      // Stiker yang sama terbaca lagi (reader UHF membaca berulang) → abaikan.
      if (p.epc && c.some((l) => l.epcs.includes(p.epc!))) return c;
      const tag = p.epc ? [p.epc] : [];
      const i = c.findIndex((l) => l.sku.toLowerCase() === p.sku.toLowerCase());
      if (i < 0) return [...c, withSource({ ...p, stocks: p.stocks ?? [], qty: 1, from: null, tie: null, manual: false, epcs: tag })];
      const n = [...c];
      n[i] = withSource({ ...n[i], qty: n[i].qty + 1, epcs: [...n[i].epcs, ...tag] });
      return n;
    });
    return true;
  }
  // Qty dikurangi / dihapus → stiker RFID terakhir ikut keluar dari daftar.
  const setQty = (sku: string, qty: number) => setCart((c) => (qty <= 0 ? c.filter((l) => l.sku !== sku) : c.map((l) => (l.sku === sku ? withSource({ ...l, qty, epcs: l.epcs.slice(0, Math.ceil(qty)) }) : l))));
  const setNote = (sku: string, note: string) => setCart((c) => c.map((l) => (l.sku === sku ? { ...l, note } : l)));
  const setFrom = (sku: string, from: string) => setCart((c) => c.map((l) => (l.sku === sku ? { ...l, from, tie: null, manual: true } : l)));
  const labelOf = (l: Line, id: string | null) => l.stocks.find((x) => x.branchId === id)?.label ?? "";
  const cartInput = () => ({
    cashierId: user!.id,
    items: cart.map((l) => ({ sku: l.sku, qty: l.qty, fromBranchId: l.from, epcs: l.epcs, note: l.note?.trim() || undefined })),
    discountPct: disc?.status === "OK" ? disc.pct : 0,
    discountRp: disc?.status === "OK" ? disc.rp ?? 0 : 0,
    discountReason: disc?.reason ?? "",
    approvalId: disc?.approvalId ?? null,
    poin,
  });

  function pay() {
    setError(null);
    const metode = PILIHAN[method] ? rek : method;
    const input = {
      ...cartInput(),
      salesId: user!.id, // sales = pengguna POS yang login
      customer,
      phone,
      method: metode,
      paid,
      splits: method === "Split" ? rows.map((x) => ({ method: x.method, amount: x.amount, qrisId: x.qris?.id ?? null })) : undefined,
      qrisId: method === "QRIS" ? qris?.id : null,
      clientId: cid.current,
    };
    start(async () => {
      let r: PosSaleResult;
      try {
        r = await posSave(input);
      } catch {
        return simpanOffline(input, metode);
      }
      if (!r.ok) return setError(r.message ?? "Gagal menyimpan.");
      const b = method === "Split" ? bagiSplit(rows, r.total!, OPSI_SPLIT.filter((m) => m !== "Tunai")) : null;
      const pays = b && !("error" in b) ? b.payments : [{ method: metode, amount: r.total! }];
      setResult({
        notaNo: r.notaNo!, soldAt: r.soldAt!, cashier: user!.name, sales: user!.name, phone, lines: r.lines ?? [], sub: r.sub ?? 0, potong: (r.promo ?? 0) + (r.discount ?? 0) + (r.poinRp ?? 0),
        total: r.total!, pays, paid: method === "Tunai" ? paid : r.total!, change: r.change ?? 0, points: r.points ?? 0,
      });
      // Laci uang terbuka otomatis kalau ada pembayaran tunai (APK iMin).
      if (pays.some((p) => p.method === "Tunai")) posNative()?.bukaLaci?.();
      setStage("done");
    });
  }

  /** Server tidak bisa dihubungi: simpan transaksi di perangkat, cetak struk dengan nomor offline, kirim nanti. */
  function simpanOffline(input: Parameters<typeof posSave>[0], metode: string) {
    const qrisLunas = method === "QRIS" ? qris?.status === "PAID" : method === "Split" ? rows.every((r) => r.method !== "QRIS" || r.qris?.status === "PAID") : true;
    if (!qrisLunas) return setError("Server tidak terhubung. QRIS tidak bisa dibuat saat offline — pakai Tunai, Debit, Kartu Kredit, atau Transfer.");
    if (poin > 0) return setError("Server tidak terhubung. Ace Points tidak bisa dipakai saat offline — matikan pakai poin.");
    if (method === "Tunai" && paid < total) return setError("Uang diterima kurang dari total.");
    const notaNo = nomorOffline(branch.name);
    const soldAt = new Date().toISOString();
    simpanAntrian([...antrian(), { clientId: input.clientId!, notaNo, input: { ...input, offline: { notaNo, soldAt } } }]);
    setResult({
      label: "OFFLINE", notaNo, soldAt, cashier: user!.name, sales: user!.name, phone, lines: cart.map((l) => ({ name: l.name, qty: l.qty, price: l.price })), sub: t.sub, potong: t.promo + t.diskon,
      total, pays: method === "Split" ? rows.map((r) => ({ method: r.method, amount: r.amount })) : [{ method: metode, amount: total }], paid: method === "Tunai" ? paid : total, change: method === "Tunai" ? paid - total : 0, points: 0,
    });
    if (metode === "Tunai") posNative()?.bukaLaci?.();
    setStage("done");
  }

  function buatQris() {
    setError(null);
    start(async () => {
      const r = await posQris(cartInput());
      if (!r.ok) return setError(r.message ?? "QRIS gagal.");
      // QRIS lama yang sudah lunas (r.lunas) → cek 3 detik berikutnya langsung PAID → nota tersimpan otomatis
      setQris({ id: r.id!, url: r.qrUrl!, amount: r.amount!, status: "PENDING" });
    });
  }

  function buatQrisBaris(i: number) {
    setError(null);
    const amt = rows[i]?.amount ?? 0;
    start(async () => {
      const r = await posQris(cartInput(), amt);
      if (!r.ok) return setError(r.message ?? "QRIS gagal.");
      setRows((rs) => rs.map((x, k) => (k === i ? { ...x, qris: { id: r.id!, url: r.qrUrl!, amount: r.amount!, status: "PENDING" } } : x)));
    });
  }

  const header = (
    <div className="flex h-16 shrink-0 items-center justify-between border-b bg-background px-6 print:hidden">
      <div className="flex items-center gap-3">
        <span className="text-18 font-bold">Tirtonichub.</span>
        <span className="rounded-sm bg-muted px-2.5 py-1 text-14 font-medium">Kasir · {branch.name}</span>
        {info && <span className="text-14 text-muted-foreground">Penjualan saya <b className="text-foreground">{rp(info.saya.total)}</b> · {info.saya.trx} trx</span>}
      </div>
      <div className="relative flex items-center gap-4 text-14">
        {tunda.length > 0 && (
          <button onClick={() => setModal("antrian")} className={`rounded-md px-3 py-1.5 font-medium ${tunda.some((a) => a.error) ? "bg-destructive text-white" : "bg-amber-500 text-black"}`}>
            Offline · {tunda.length} nota belum terkirim
          </button>
        )}
        <span className="font-medium">{user.name}</span>
        <button onClick={() => setModal("online")} className={`flex items-center gap-1.5 rounded-md border px-3 py-1.5 ${onlineBaru ? "border-primary bg-primary text-primary-foreground" : ""}`}>
          Nota online{onlineBaru > 0 && <b className="rounded-full bg-background px-1.5 text-12 text-foreground">{onlineBaru}</b>}
        </button>
        <button onClick={() => setModal("shift")} className="rounded-md border px-3 py-1.5 font-medium">Tutup kasir</button>
        <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-1.5 rounded-md border px-3 py-1.5"><Menu className="h-4 w-4" /> Menu</button>
        {menu && <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />}
        {menu && (
          <div className="fixed right-6 top-16 z-50 w-60 rounded-lg border bg-background p-1 shadow-lg">
            {([["minta", "Minta barang ke gudang"], ["as", "After sales (barang kembali)"], ["retur", "Retur / tukar ukuran"], ["po", "Ambil pre-order / pesanan"], ["senar", "Ambil raket stringing"], ["cetak", "Riwayat transaksi"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => { setMenu(false); setModal(k); }} className="block w-full rounded-md px-3 py-2.5 text-left hover:bg-muted">{l}</button>
            ))}
            <button onClick={() => { setMenu(false); bukaLaciMenu(); }} className="block w-full rounded-md px-3 py-2.5 text-left hover:bg-muted">Buka laci</button>
          </div>
        )}
        {/* Ganti kasir di tengah transaksi: keranjang, pesanan ditahan & tahap bayar tetap; nota tercatat atas kasir yang menekan Lunas. Tutup shift tetap mengosongkan. */}
        <button onClick={() => setUser(null)} className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
          <UserRound className="h-4 w-4" /> Ganti pengguna
        </button>
      </div>
    </div>
  );

  const modals = (
    <>
      {modal === "diskon" && (
        <DiskonModal
          sebelum={t.sub - t.promo}
          onClose={() => setModal(null)}
          onApply={(pct, reason, rp) => {
            setModal(null);
            if (!rp && pct <= DISKON_BEBAS) return set({ disc: { pct, reason, status: "OK" } });
            start(async () => {
              const r = await posMintaDiskon({ ...cartInput(), discountPct: rp ? 0 : pct, discountRp: rp, discountReason: reason, approvalId: null });
              if (!r.ok) return setError(r.message ?? "Gagal minta persetujuan.");
              set({ disc: { pct: rp ? 0 : pct, rp, reason, approvalId: r.id, status: "MENUNGGU" } });
              setError(null);
            });
          }}
        />
      )}
      {modal === "antrian" && <AntrianModal list={tunda} onClose={() => setModal(null)} />}
      {modal === "retur" && <ReturModal userId={user.id} onClose={() => setModal(null)} />}
      {modal === "as" && <AfterSalesModal userId={user.id} onClose={() => setModal(null)} />}
      {modal === "minta" && <MintaModal userId={user.id} items={cat.items ?? []} onClose={() => setModal(null)} />}
      {modal === "laci" && <LaciModal userId={user.id} onClose={() => setModal(null)} />}
      {(modal === "po" || modal === "senar") && <AmbilModal jenis={modal} userId={user.id} phone={phone} onClose={() => setModal(null)} />}
      {modal === "online" && (
        <OnlineModal
          list={online}
          onClose={() => setModal(null)}
          onPick={(o) => {
            setReprint({ label: KODE_ONLINE[o.platform] ?? "ONLINE", notaNo: o.orderSn, soldAt: o.orderedAt, cashier: user.name, sales: user.name, phone: null, lines: o.lines, sub: o.sub, potong: o.potong, total: o.sub - o.potong, pays: [{ method: PLATFORM_NOTA[o.platform] ?? o.platform, amount: o.sub - o.potong }], paid: o.sub - o.potong, change: 0 });
            void posNotaOnlineCetak(o.id, user.id);
            setOnline((l) => l.map((x) => (x.id === o.id ? { ...x, notaAt: new Date().toISOString() } : x)));
          }}
        />
      )}
      {modal === "cetak" && <CetakModal onClose={() => setModal(null)} onPick={(s) => { setModal(null); setReprint(s); }} />}
      {modal === "shift" && <ShiftModal userId={user.id} onClose={() => setModal(null)} ditahan={held.length} onDone={() => { setModal(null); setOrder(kosong()); setUser(null); }} />}
      {reprint && <Struk s={reprint} alamat={branch.address} />}
    </>
  );

  if (stage === "done" && result)
    return (
      <div className="flex h-screen flex-col bg-muted">
        {header}
        <Struk s={result} alamat={branch.address} />
        <div className="flex flex-1 flex-col items-center justify-center gap-6 print:hidden">
          <CircleCheck className="h-16 w-16 text-success" />
          <div className="text-center">
            <p className="text-[40px] font-bold">Lunas · {rp(result.total)}</p>
            <p className="text-16 text-muted-foreground">Nota {result.notaNo} · struk dikirim ke WA pelanggan{result.points ? ` · +${result.points} Ace Points` : ""}</p>
          </div>
          {result.change > 0 && (
            <div className="rounded-lg bg-success/10 px-8 py-4 text-center">
              <p className="text-14 text-success">Kembalian</p>
              <p className="text-[32px] font-bold text-success">{rp(result.change)}</p>
            </div>
          )}
          <div className="flex gap-3">
            <button onClick={cetakStruk} className="flex h-14 items-center gap-2 rounded-md bg-primary px-8 text-16 font-semibold text-primary-foreground"><Printer className="h-5 w-5" /> Print struk</button>
            <button autoFocus onClick={reset} className="h-14 rounded-md border bg-background px-8 text-16 font-semibold">Transaksi baru</button>
          </div>
        </div>
      </div>
    );

  if (stage === "pay")
    return (
      <div className="flex h-screen flex-col bg-background">
        {header}
        <Pay
          total={total}
          method={method}
          setMethod={(m) => { setMethod(m); setPaid(0); setError(null); if (PILIHAN[m]) setRek(PILIHAN[m]![0]); setRows(m === "Split" ? [{ method: "Tunai", amount: total }] : []); }}
          rows={rows}
          setRows={setRows}
          onQrisBaris={buatQrisBaris}
          rek={rek}
          setRek={setRek}
          paid={paid}
          setPaid={setPaid}
          qrisOn={!!info?.qris}
          qris={qris}
          onQris={buatQris}
          pending={pending}
          error={error}
          onBack={() => { setError(null); setQris(null); setStage("sale"); }}
          onTahan={hold}
          onPay={pay}
        />
      </div>
    );

  const sudahSaran = new Set<string>();
  return (
    <div className="flex h-screen flex-col bg-background">
      {header}
      {modals}
      <div className="flex min-h-0 flex-1 print:hidden">
        <CatalogPanel cat={cat} terlaris={info?.terlaris ?? []} onAdd={add} userId={user.id} />
        <div className="flex w-[420px] shrink-0 flex-col border-l">
          <div className="space-y-2 p-5 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-primary px-3 py-1 text-12 font-semibold text-primary-foreground">Aktif{cart.length ? ` · ${fmtQty(cart.reduce((n, l) => n + l.qty, 0))}` : ""}</span>
              {held.map((h, i) => (
                <button key={i} onClick={() => resume(i)} className="max-w-full rounded-md border px-2.5 py-1 text-left text-12 leading-tight">
                  <span className="font-semibold">{h.customer.trim() || (h.phone ? `…${h.phone.replace(/\D/g, "").slice(-4)}` : "Tanpa nama")}</span>
                  {" · "}{rp(h.cart.reduce((n, l) => n + nilaiBaris(l.price, l.qty), 0))}
                  {h.at ? ` · ${new Date(h.at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}` : ""}
                  {h.qris ? <span className="text-primary"> · QRIS dibuat</span> : h.disc?.status === "MENUNGGU" ? <span className="text-warning"> · menunggu Owner</span> : h.disc?.status === "OK" ? <span className="text-success"> · diskon OK</span> : null}
                </button>
              ))}
              <button onClick={hold} disabled={!cart.length} className="ml-auto rounded-md border px-2.5 py-1 text-12 disabled:opacity-40">Tahan <kbd className="text-muted-foreground">F8</kbd></button>
              {cart.length > 0 && <button onClick={() => set({ cart: [] })} className="text-12 text-destructive">Kosongkan</button>}
            </div>
            <p className="text-14 text-muted-foreground">Sales: <span className="font-semibold text-foreground">{user.name}</span> · masuk bonus</p>
            <div className="flex gap-2">
              <input value={phone} onChange={(e) => set({ phone: e.target.value, pakaiPoin: false })} inputMode="tel" placeholder="No. WA pelanggan (wajib)" className="h-11 min-w-0 flex-1 rounded-md bg-muted px-3 text-14 outline-none" />
              <input value={customer} onChange={(e) => set({ customer: e.target.value })} placeholder="Nama (opsional)" className="h-11 w-36 rounded-md bg-muted px-3 text-14 outline-none" />
            </div>
            {member ? (
              <div className="rounded-md bg-muted px-3 py-2 text-12">
                <p className="font-semibold">{member.name ?? "Member"} · {member.tier}</p>
                <p className="text-muted-foreground">{member.balance.toLocaleString("id-ID")} Ace Points (= {rp(member.balance * ACE_RP)}) · {member.count} nota</p>
                {member.balance >= MIN_POIN && cart.length > 0 && (
                  <button onClick={() => set({ pakaiPoin: !order.pakaiPoin })} className={`mt-2 w-full rounded-md border px-3 py-2 text-14 font-semibold ${order.pakaiPoin ? "border-success bg-success/10 text-success" : "bg-background"}`}>
                    {order.pakaiPoin ? `✓ Pakai ${poin.toLocaleString("id-ID")} poin (−${rp(poin * ACE_RP)}) · batalkan` : `Pakai poin? ${poinMaks(member.balance, t.total).toLocaleString("id-ID")} poin = −${rp(poinMaks(member.balance, t.total) * ACE_RP)}`}
                  </button>
                )}
                {member.balance > 0 && member.balance < MIN_POIN && <p className="mt-1 text-muted-foreground">Poin bisa dipakai mulai {MIN_POIN} poin.</p>}
              </div>
            ) : phone.replace(/\D/g, "").length >= 10 ? (
              <p className="text-12 text-muted-foreground">Pelanggan baru — otomatis jadi member setelah bayar.</p>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5">
            {cart.length === 0 && <p className="py-16 text-center text-14 text-muted-foreground">Belum ada barang. Scan barcode / stiker RFID atau ketuk barang di kiri.</p>}
            {cart.map((l) => {
              const kat = kategori(l.name);
              const sr = SARAN[kat];
              const saran = sr && !sudahSaran.has(kat) && !cart.some((x) => sr.cari.test(x.name)) ? cat.items?.find((p) => sr.cari.test(p.name)) : undefined;
              if (saran) sudahSaran.add(kat);
              return (
                <div key={l.sku} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b py-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-16 leading-snug">{l.name}</p>
                    <p className="text-12 text-muted-foreground">
                      {rp(l.price)}
                      {l.epcs.length > 0 && <span className="ml-1.5">· RFID {l.epcs.length}</span>}
                      {l.from && (
                        <span className={`ml-1.5 rounded-full px-2 py-0.5 ${l.stocks.find((x) => x.branchId === l.from)?.mine ? "bg-muted" : "bg-warning/15 text-warning"}`}>
                          Stok {labelOf(l, l.from)}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center rounded-md border">
                    <button onClick={() => setQty(l.sku, l.qty - langkahQty(l.name))} className="grid h-9 w-9 place-items-center" aria-label="Kurangi">{l.qty <= langkahQty(l.name) ? <Trash2 className="h-4 w-4" /> : <Minus className="h-4 w-4" />}</button>
                    <span className="min-w-6 text-center text-16 font-semibold">{fmtQty(l.qty)}</span>
                    <button onClick={() => setQty(l.sku, l.qty + langkahQty(l.name))} className="grid h-9 w-9 place-items-center" aria-label="Tambah"><Plus className="h-4 w-4" /></button>
                  </div>
                  <p className="w-24 text-right text-16 font-semibold">{rp(nilaiBaris(l.price, l.qty))}</p>
                  <input
                    value={l.note ?? ""}
                    onChange={(e) => setNote(l.sku, e.target.value.slice(0, 200))}
                    placeholder="Keterangan (opsional)"
                    aria-label={`Keterangan ${l.name}`}
                    className="h-8 w-full rounded-md border bg-background px-2.5 text-14"
                  />
                  {l.tie && (
                    <div className="flex w-full flex-wrap items-center gap-2 rounded-md bg-warning/10 px-3 py-2 text-12">
                      <span className="text-warning">Stok cabang sendiri kurang, stok cabang lain sama. Ambil dari:</span>
                      {l.tie.map((id) => (
                        <button key={id} onClick={() => setFrom(l.sku, id)} className="rounded-full border border-warning bg-background px-3 py-1 font-semibold">
                          {labelOf(l, id)} ({l.stocks.find((x) => x.branchId === id)?.stock})
                        </button>
                      ))}
                    </div>
                  )}
                  {saran && (
                    <div className="flex w-full items-center justify-between gap-2 rounded-md bg-primary/5 px-3 py-1.5 text-12">
                      <span>{sr!.teks}</span>
                      <button onClick={() => add(saran)} className="rounded-full border bg-background px-3 py-1 font-semibold">+ {saran.name.slice(0, 28)} · {rp(saran.price)}</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="space-y-2 border-t p-5">
            <div className="flex justify-between text-14"><span className="text-muted-foreground">Subtotal</span><span>{rp(t.sub)}</span></div>
            {t.promo > 0 && <div className="flex justify-between text-14 text-success"><span>Promo · {t.promoLabel.join(", ")}</span><span>− {rp(t.promo)}</span></div>}
            <div className="flex items-center justify-between text-14">
              {disc ? (
                <>
                  <span className={disc.status === "OK" ? "text-success" : "text-warning"}>
                    {disc.rp ? `Harga khusus ${rp(t.sub - t.promo - disc.rp)}` : `Diskon ${disc.pct}%`} · {disc.reason}{disc.status === "MENUNGGU" ? " · menunggu Owner…" : disc.rp || disc.pct > DISKON_BEBAS ? " · disetujui" : ""}
                  </span>
                  <span className="flex items-center gap-2">
                    {disc.status === "OK" && <span className="text-success">− {rp(t.diskon)}</span>}
                    <button onClick={() => set({ disc: null })} aria-label="Hapus diskon"><X className="h-4 w-4 text-muted-foreground" /></button>
                  </span>
                </>
              ) : (
                <>
                  <span className="text-muted-foreground">Diskon</span>
                  <button disabled={!cart.length} onClick={() => setModal("diskon")} className="rounded-md border px-2.5 py-1 text-12 disabled:opacity-40">+ Diskon <kbd className="text-muted-foreground">F2</kbd></button>
                </>
              )}
            </div>
            {poin > 0 && <div className="flex justify-between text-14 text-success"><span>Ace Points · {poin.toLocaleString("id-ID")} poin</span><span>− {rp(poin * ACE_RP)}</span></div>}
            <div className="flex items-center justify-between py-1"><span className="text-18 font-semibold">Total</span><span className="text-24 font-bold">{rp(total)}</span></div>
            {error && <p className="text-12 text-destructive">{error}</p>}
            <button disabled={!ready} onClick={toPay} className="h-14 w-full rounded-md bg-primary text-18 font-semibold text-primary-foreground disabled:opacity-40">
              {!cart.length ? "Bayar" : needPick ? "Pilih sumber stok dulu" : phone.replace(/\D/g, "").length < 10 ? "Isi no. WA dulu" : disc?.status === "MENUNGGU" ? "Menunggu persetujuan diskon…" : <>Bayar {rp(total)} <kbd className="text-14 opacity-60">F4</kbd></>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4 print:hidden" onClick={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-lg bg-background p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-18 font-bold">{title}</h3>
          <button onClick={onClose} aria-label="Tutup"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Barang belum ada harga → kasir isi harga jual; tersimpan ke harga toko (Accurate) di Produk Master. */
function IsiHargaModal({ p, userId, onClose, onDone }: { p: Addable; userId: string; onClose: () => void; onDone: (price: number) => void }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const price = Number(v.replace(/\D/g, "")) || 0;
  const simpan = () =>
    start(async () => {
      const r = await posIsiHarga(userId, p.sku, price).catch(() => ({ ok: false, message: "Gagal menyimpan. Cek koneksi." }));
      if (r.ok) onDone(price);
      else setErr(r.message ?? "Gagal menyimpan.");
    });
  return (
    <Modal title="Harga belum ada" onClose={onClose}>
      <p className="text-16 font-semibold">{p.name}</p>
      <p className="mb-3 text-14 text-muted-foreground">{p.sku} · harga yang diisi langsung tersimpan sebagai harga toko (Accurate) di Produk Master.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (price >= 1000) simpan(); }} className="space-y-3">
        <input autoFocus inputMode="numeric" value={price ? price.toLocaleString("id-ID") : ""} onChange={(e) => { setV(e.target.value); setErr(null); }} placeholder="Harga jual (Rp)" className="h-12 w-full rounded-md border bg-background px-4 text-18 tabular-nums" />
        {err && <p className="text-14 text-destructive">{err}</p>}
        <SubmitButton polos loading={pending} disabled={pending || price < 1000} className="h-12 w-full rounded-md bg-primary text-16 font-semibold text-primary-foreground disabled:opacity-40">Simpan harga & masukkan</SubmitButton>
      </form>
    </Modal>
  );
}

/** Nota offline di perangkat ini (alert/confirm tidak tampil di WebView iMin → jendela sendiri). */
function AntrianModal({ list, onClose }: { list: Antrian<Parameters<typeof posSave>[0]>[]; onClose: () => void }) {
  const [yakin, setYakin] = useState<string | null>(null);
  return (
    <Modal title="Nota belum terkirim" onClose={onClose}>
      <p className="mb-3 text-14 text-muted-foreground">Tersimpan di perangkat ini, dikirim otomatis tiap 20 detik. Yang merah ditolak server — catat manual dulu bila perlu, lalu hapus dari antrean.</p>
      <div className="space-y-2">
        {list.map((a) => {
          const m = a.input.offline?.soldAt ?? "";
          return (
            <div key={a.clientId} className={`rounded-md border p-3 text-14 ${a.error ? "border-destructive" : ""}`}>
              <div className="flex justify-between font-medium"><span>{a.notaNo}</span><span>{m ? new Date(m).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" }) : ""}</span></div>
              <p className="text-muted-foreground">{a.input.method} · {a.input.items.length} barang · WA {a.input.phone || "-"}</p>
              {a.error && <p className="mt-1 text-destructive">Ditolak: {a.error}</p>}
              <button
                onClick={() => (yakin === a.clientId ? simpanAntrian(antrian().filter((x) => x.clientId !== a.clientId)) : setYakin(a.clientId))}
                className="mt-2 rounded-md border px-3 py-1.5 text-12 text-destructive"
              >
                {yakin === a.clientId ? "Ketuk lagi untuk hapus" : "Hapus dari antrean"}
              </button>
            </div>
          );
        })}
      </div>
      <button onClick={() => { window.dispatchEvent(new Event("online")); onClose(); }} className="mt-4 h-11 w-full rounded-md bg-primary font-semibold text-primary-foreground">Kirim ulang sekarang</button>
    </Modal>
  );
}

function DiskonModal({ sebelum, onClose, onApply }: { sebelum: number; onClose: () => void; onApply: (pct: number, reason: string, rp: number) => void }) {
  const [pct, setPct] = useState(DISKON_PILIHAN[0]);
  const [reason, setReason] = useState(ALASAN_DISKON[0]);
  const [harga, setHarga] = useState(""); // harga khusus (total jadi); diisi → selalu minta persetujuan Owner
  const jadi = Number(harga.replace(/\D/g, "")) || 0;
  const potong = jadi > 0 && jadi < sebelum ? sebelum - jadi : 0;
  return (
    <Modal title="Diskon" onClose={onClose}>
      <p className="mb-3 text-14 text-muted-foreground">Sampai {DISKON_BEBAS}% langsung. Di atas {DISKON_BEBAS}% dikirim WA ke Owner — kasir lanjut otomatis setelah Owner balas &quot;setuju&quot;. Semua diskon tercatat atas nama kasir.</p>
      <div className="mb-3 grid grid-cols-4 gap-2">
        {DISKON_PILIHAN.map((p) => (
          <button key={p} onClick={() => { setPct(p); setHarga(""); }} className={`rounded-md border py-3 text-16 font-semibold ${pct === p && !harga ? "border-primary bg-primary text-primary-foreground" : ""}`}>{p}%</button>
        ))}
      </div>
      <label className="mb-3 block text-14">
        <span className="text-muted-foreground">Atau harga khusus (total jadi, dari {rp(sebelum)}) — wajib disetujui Owner</span>
        <input inputMode="numeric" value={harga ? Number(harga.replace(/\D/g, "") || 0).toLocaleString("id-ID") : ""} onChange={(e) => setHarga(e.target.value)} placeholder="mis. 1.500.000" className="mt-1 h-11 w-full rounded-md bg-muted px-3 text-16 tabular-nums" />
        {jadi > 0 && (potong ? <span className="mt-1 block text-12 text-muted-foreground">Potongan {rp(potong)}</span> : <span className="mt-1 block text-12 text-destructive">Harga khusus harus di bawah {rp(sebelum)}.</span>)}
      </label>
      <select value={reason} onChange={(e) => setReason(e.target.value)} className="mb-4 h-11 w-full rounded-md bg-muted px-3 text-14">
        {ALASAN_DISKON.map((a) => <option key={a}>{a}</option>)}
      </select>
      <button autoFocus disabled={jadi > 0 && !potong} onClick={() => onApply(pct, reason, potong)} className="h-12 w-full rounded-md bg-primary text-16 font-semibold text-primary-foreground disabled:opacity-50">{potong || pct > DISKON_BEBAS ? "Minta persetujuan Owner" : "Terapkan"}</button>
    </Modal>
  );
}

type NotaPos = NonNullable<Awaited<ReturnType<typeof posNota>>>;
const keStruk = (n: NotaPos): StrukData => ({
  notaNo: n.notaNo, soldAt: n.soldAt, cashier: n.employee ?? "", sales: n.salesman ?? "", phone: n.phone, lines: n.lines, sub: n.sub, potong: n.sub - n.total, total: n.total, pays: n.payments,
  paid: n.payments.reduce((a, p) => a + p.amount, 0), change: 0,
});

/** Retur: kasir scan barang dari nota (RFID ditulis lagi ke SKU-nya) → WA ke Stockroom → disetujui → stok kembali. */
// ponytail: false sementara — uji laci di iMin tanpa WA setuju Owner (23 Des). true = minta izin Owner lagi.
const IZIN_LACI = false;

/** Buka laci dari menu: minta izin Owner (WA "setuju"), laci terbuka otomatis setelah disetujui. Bayar tunai tetap membuka laci sendiri. */
function LaciModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [alasan, setAlasan] = useState("");
  const [wait, setWait] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!wait) return;
    const h = setInterval(async () => {
      const s = await posCekSetuju(wait).catch(() => "");
      if (!s || s === "MENUNGGU") return;
      setWait(null);
      if (s !== "SETUJU") return setMsg(s === "TOLAK" ? "Ditolak Owner." : "Permintaan kedaluwarsa.");
      const r = await posBukaLaci(userId, wait).catch(() => ({ ok: false, message: "Gagal mencatat buka laci." }));
      if (!r.ok) return setMsg(r.message ?? "Gagal.");
      if (!posNative()?.bukaLaci) return setMsg("Disetujui, tapi laci hanya bisa dibuka dari APK Tirtonic POS di iMin.");
      posNative()?.bukaLaci?.();
      onClose();
    }, 3000);
    return () => clearInterval(h);
  }, [wait, userId, onClose]);

  const minta = () =>
    start(async () => {
      const r = await posMintaLaci(userId, alasan);
      setMsg(r.message ?? null);
      if (r.ok && r.id) setWait(r.id);
    });

  return (
    <Modal title="Buka laci" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-14 text-muted-foreground">Laci terbuka otomatis setelah Owner membalas <b>setuju</b> di WhatsApp.</p>
        <input autoFocus value={alasan} onChange={(e) => setAlasan(e.target.value)} disabled={!!wait} placeholder="Alasan (mis. tukar uang kecil)" className="h-12 w-full rounded-md border px-3 text-16 outline-none" />
        {msg && <p className="text-14">{msg}</p>}
        <button onClick={minta} disabled={pending || !!wait || !alasan.trim()} className="flex h-12 w-full items-center justify-center rounded-md bg-primary text-16 font-semibold text-primary-foreground disabled:opacity-50">
          {wait ? "Menunggu persetujuan Owner…" : "Minta izin buka laci"}
        </button>
      </div>
    </Modal>
  );
}

const STATUS_MINTA: Record<string, string> = { DIMINTA: "Menunggu gudang", DIKIRIM: "Dikirim", DITERIMA: "Sudah sampai", BELI: "Kosong, dibelikan", BATAL: "Dibatalkan" };

/** After sales: barang retur/cancel pesanan online dikirim balik customer → sales tekan Diterima → Stock Room cek. */
function AfterSalesModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [list, setList] = useState<Awaited<ReturnType<typeof posAfterSales>> | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => { posAfterSales().then(setList).catch(() => setList([])); }, []);
  const terima = (id: string) =>
    start(async () => {
      const r = await posAfterSalesTerima(userId, id);
      setMsg({ ok: r.ok, text: r.message ?? "" });
      if (r.ok) setList(await posAfterSales());
    });
  return (
    <Modal title="After sales — barang kembali" onClose={onClose}>
      <div className="space-y-2 text-14">
        {list === null && <p className="text-muted-foreground">Memuat…</p>}
        {list?.length === 0 && <p className="text-muted-foreground">Tidak ada barang after sales yang ditunggu.</p>}
        {list?.map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-md border p-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{r.jenis === "RETUR" ? "Retur" : "Cancel"} · {r.notaNo}</p>
              <p className="truncate text-12 text-muted-foreground">{r.nama || "-"} · {r.alasan}</p>
            </div>
            <button type="button" disabled={pending} onClick={() => terima(r.id)} className="h-11 shrink-0 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50">Barang diterima</button>
          </div>
        ))}
        {msg && <p className={msg.ok ? "text-emerald-600" : "text-destructive"}>{msg.text}</p>}
      </div>
    </Modal>
  );
}

/** Minta barang ke gudang (WMS): pilih barang, jumlah, alasan; pembeli menunggu → nama + HP. Di bawah: status permintaan cabang ini. */
function MintaModal({ userId, items, onClose }: { userId: string; items: PosCatalogItem[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [p, setP] = useState<PosCatalogItem | null>(null);
  const [qty, setQty] = useState(1);
  const [alasan, setAlasan] = useState("HABIS");
  const [pembeli, setPembeli] = useState("");
  const [hp, setHp] = useState("");
  const [catatan, setCatatan] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [riwayat, setRiwayat] = useState<Awaited<ReturnType<typeof posPermintaanCabang>>>([]);
  const [pending, start] = useTransition();
  useEffect(() => { posPermintaanCabang().then(setRiwayat).catch(() => {}); }, []);
  const kata = q.toLowerCase().split(/\s+/).filter(Boolean);
  const cocok = kata.length ? items.filter((x) => !x.sku.startsWith("JASA-") && kata.every((k) => `${x.name} ${x.sku}`.toLowerCase().includes(k))).slice(0, 8) : [];
  const kirim = () =>
    start(async () => {
      if (!p) return;
      const r = await posMintaBarang({ cashierId: userId, sku: p.sku, qty, alasan, pembeli, pembeliHp: hp, catatan });
      setMsg({ ok: r.ok, text: r.message ?? "" });
      if (r.ok) { setP(null); setQ(""); setQty(1); setPembeli(""); setHp(""); setCatatan(""); posPermintaanCabang().then(setRiwayat).catch(() => {}); }
    });
  const f = "h-11 w-full rounded-md border bg-background px-3 text-14";
  return (
    <Modal title="Minta barang ke gudang" onClose={onClose}>
      <div className="space-y-3">
        {!p ? (
          <>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama / SKU barang" aria-label="Cari barang" className={f} />
            <div className="divide-y rounded-md border">
              {cocok.map((x) => (
                <button key={x.sku} type="button" onClick={() => setP(x)} className="flex w-full items-center gap-2 p-2 text-left text-14 hover:bg-muted">
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                  <span className="text-12 text-muted-foreground">{x.stocks.filter((s) => s.stock > 0).map((s) => `${s.label} ${s.stock}`).join(" · ") || "Kosong semua"}</span>
                </button>
              ))}
              {kata.length > 0 && !cocok.length && <p className="p-2 text-14 text-muted-foreground">Tidak ketemu.</p>}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 rounded-md border p-2 text-14">
              <span className="min-w-0 flex-1"><b>{p.name}</b><span className="block text-12 text-muted-foreground">{p.stocks.map((s) => `${s.label} ${s.stock}`).join(" · ")}</span></span>
              <button type="button" onClick={() => setP(null)} className="text-12 underline">Ganti</button>
            </div>
            <label className="flex items-center gap-2 text-14">Jumlah <input type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))} className="h-11 w-24 rounded-md border bg-background px-2 text-right" /></label>
            <div className="grid grid-cols-3 gap-2 text-14">
              {([["HABIS", "Stok habis"], ["PAJANG", "Stok pajang"], ["PEMBELI", "Pembeli menunggu"]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setAlasan(k)} className={`h-11 rounded-md border px-2 ${alasan === k ? "border-primary bg-primary text-primary-foreground" : ""}`}>{l}</button>
              ))}
            </div>
            {alasan === "PEMBELI" && (
              <div className="grid grid-cols-2 gap-2">
                <input value={pembeli} onChange={(e) => setPembeli(e.target.value)} placeholder="Nama pembeli" aria-label="Nama pembeli" className={f} />
                <input value={hp} onChange={(e) => setHp(e.target.value)} inputMode="tel" placeholder="No. HP pembeli" aria-label="No. HP pembeli" className={f} />
              </div>
            )}
            <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan (opsional, mis. ukuran / warna)" aria-label="Catatan" className={f} />
            <button type="button" disabled={pending || (alasan === "PEMBELI" && (!pembeli.trim() || !hp.trim()))} onClick={kirim} className="h-12 w-full rounded-md bg-primary text-16 font-semibold text-primary-foreground disabled:opacity-50">{pending ? "Mengirim…" : "Kirim permintaan"}</button>
          </>
        )}
        {msg && <p className={`text-14 ${msg.ok ? "text-emerald-600" : "text-destructive"}`}>{msg.text}</p>}
        {riwayat.length > 0 && (
          <div className="space-y-1 border-t pt-3 text-14">
            <p className="font-semibold">Permintaan cabang ini</p>
            {riwayat.map((r) => (
              <div key={r.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{r.nama} ×{r.qty}{r.pembeli ? ` · ${r.pembeli}` : ""}</span>
                <span className={`text-12 ${r.status === "DITERIMA" ? "text-emerald-600" : r.status === "BATAL" ? "text-destructive" : "text-muted-foreground"}`}>{STATUS_MINTA[r.status] ?? r.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

function ReturModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [no, setNo] = useState("");
  const [nota, setNota] = useState<NotaPos | null>(null);
  const [rows, setRows] = useState<Record<string, { qty: number; epcs: string[] }>>({});
  const [sel, setSel] = useState<string | null>(null);
  const [alasan, setAlasan] = useState("");
  const [method, setMethod] = useState("Tunai");
  const [msg, setMsg] = useState<string | null>(null);
  const [wait, setWait] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const scan = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!wait) return;
    const h = setInterval(async () => {
      const s = await posCekSetuju(wait).catch(() => "");
      if (s && s !== "MENUNGGU") {
        setStatus(s);
        setWait(null);
      }
    }, 3000);
    return () => clearInterval(h);
  }, [wait]);

  const muat = () =>
    start(async () => {
      const n = await posNota(no);
      if (!n) return setMsg("Nota tidak ditemukan di cabang ini.");
      setNota(n);
      setRows({});
      setMsg(null);
    });
  const ubah = (sku: string, f: (r: { qty: number; epcs: string[] }) => { qty: number; epcs: string[] }) => setRows((r) => ({ ...r, [sku]: f(r[sku] ?? { qty: 0, epcs: [] }) }));
  function onScan(e: React.FormEvent) {
    e.preventDefault();
    const c = (scan.current?.value ?? "").trim().toUpperCase();
    if (scan.current) scan.current.value = "";
    if (!c || !nota) return;
    const maxOf = (sku: string) => nota.lines.find((l) => l.sku === sku)?.qty ?? 0;
    if (isTag(c)) {
      if (Object.values(rows).some((r) => r.epcs.includes(c))) return;
      // Stiker lama barang ini (tercatat di nota) → baris itu; stiker baru → ditulis ke barang yang dipilih.
      const asal = nota.lines.find((l) => l.epcs.includes(c))?.sku ?? sel;
      if (!asal) return setMsg("Stiker baru: pilih dulu barangnya di daftar, lalu scan lagi.");
      ubah(asal, (r) => ({ epcs: [...r.epcs, c], qty: Math.min(maxOf(asal), Math.max(r.qty, r.epcs.length + 1)) }));
      setSel(asal);
      return setMsg(null);
    }
    const l = nota.lines.find((x) => x.sku.toUpperCase() === c);
    if (!l) return setMsg(`${c} tidak ada di nota ini.`);
    ubah(l.sku, (r) => ({ ...r, qty: Math.min(l.qty, r.qty + langkahQty(l.name)) }));
    setSel(l.sku);
    setMsg(null);
  }
  const kirim = () =>
    start(async () => {
      const r = await posMintaRetur({ cashierId: userId, notaNo: nota!.notaNo, lines: Object.entries(rows).map(([sku, v]) => ({ sku, qty: v.qty, epcs: v.epcs })), alasan, method });
      setMsg(r.message ?? null);
      if (r.ok) setWait(r.id!);
    });
  const faktor = nota?.sub ? nota.total / nota.sub : 1;
  const refund = nota ? Object.entries(rows).reduce((n, [sku, v]) => n + nilaiBaris(Math.round((nota.lines.find((l) => l.sku === sku)?.price ?? 0) * faktor), v.qty), 0) : 0;

  return (
    <Modal title="Retur / tukar ukuran" onClose={onClose}>
      {status ? (
        <div className="space-y-3 text-center">
          <p className={`text-18 font-bold ${status === "SETUJU" ? "text-success" : "text-destructive"}`}>{status === "SETUJU" ? "Retur disetujui Stockroom" : status === "TOLAK" ? "Retur ditolak Stockroom" : "Permintaan kedaluwarsa"}</p>
          {status === "SETUJU" && <p className="text-14">Kembalikan {rp(refund)} ke pelanggan lewat {method}. Stok & stiker RFID sudah kembali. Untuk tukar ukuran, buat transaksi baru.</p>}
          <button onClick={onClose} className="h-11 w-full rounded-md bg-primary font-semibold text-primary-foreground">Tutup</button>
        </div>
      ) : wait ? (
        <p className="py-6 text-center text-14">{msg}<br /><span className="text-muted-foreground">Halaman ini lanjut otomatis setelah Stockroom balas &quot;setuju&quot;.</span></p>
      ) : !nota ? (
        <div className="space-y-3">
          <input autoFocus value={no} onChange={(e) => setNo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && muat()} placeholder="No. nota struk / no. pesanan website (TIRT-…)" className="h-11 w-full rounded-md bg-muted px-3 text-14 outline-none" />
          {msg && <p className="text-12 text-destructive">{msg}</p>}
          <SubmitButton polos loading={!!pending} disabled={!no.trim() || pending} onClick={muat} className="h-11 w-full rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-40">Cari nota</SubmitButton>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-12 text-muted-foreground">Nota {nota.notaNo} · {new Date(nota.soldAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "short", timeStyle: "short" })} · {nota.customer ?? nota.phone}</p>
          <form onSubmit={onScan}>
            <input ref={scan} autoFocus placeholder="Scan stiker RFID / barcode barang retur" className="h-11 w-full rounded-md border px-3 text-14 outline-none" />
          </form>
          {nota.lines.map((l) => {
            const r = rows[l.sku] ?? { qty: 0, epcs: [] };
            return (
              <div key={l.sku || l.name} onClick={() => l.sku && setSel(l.sku)} className={`flex items-center gap-2 rounded-md border p-2 text-14 ${sel === l.sku ? "border-primary" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="break-words leading-snug">{l.name}</p>
                  {l.sku ? <p className="text-12 text-muted-foreground">Dibeli {fmtQty(l.qty)} · RFID ditulis {r.epcs.length}</p> : <p className="text-12 text-warning">SKU barang website ini belum terhubung ke Accurate — retur lewat Admin.</p>}
                </div>
                <button onClick={() => ubah(l.sku, (x) => { const q = Math.max(0, x.qty - langkahQty(l.name)); return { qty: q, epcs: x.epcs.slice(0, Math.ceil(q)) }; })} disabled={!l.sku} className="grid h-8 w-8 place-items-center rounded border disabled:opacity-30" aria-label="Kurangi"><Minus className="h-4 w-4" /></button>
                <span className="min-w-5 text-center font-semibold">{fmtQty(r.qty)}</span>
                <button onClick={() => ubah(l.sku, (x) => ({ ...x, qty: Math.min(l.qty, x.qty + langkahQty(l.name)) }))} disabled={!l.sku} className="grid h-8 w-8 place-items-center rounded border disabled:opacity-30" aria-label="Tambah"><Plus className="h-4 w-4" /></button>
              </div>
            );
          })}
          <input value={alasan} onChange={(e) => setAlasan(e.target.value)} placeholder="Alasan (mis. ukuran kekecilan, cacat)" className="h-11 w-full rounded-md bg-muted px-3 text-14 outline-none" />
          <div className="flex items-center gap-2 text-14">
            <span>Refund lewat</span>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className="h-10 flex-1 rounded-md bg-muted px-2">
              {OPSI_SPLIT.filter((m) => m !== "QRIS" && !m.startsWith("Kredit ")).map((m) => <option key={m} value={m}>{labelMetode(m)}</option>)}
            </select>
            <b>{rp(refund)}</b>
          </div>
          {msg && <p className="text-12 text-destructive">{msg}</p>}
          <SubmitButton polos loading={!!pending} disabled={pending || !refund || !alasan.trim()} onClick={kirim} className="h-12 w-full rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-40">Kirim ke Stockroom (WA)</SubmitButton>
        </div>
      )}
    </Modal>
  );
}

/** Ambil pre-order / raket stringing: data dari tirtonic.com, ditandai diambil di sana. */
function AmbilModal({ jenis, userId, phone, onClose }: { jenis: "po" | "senar"; userId: string; phone: string; onClose: () => void }) {
  const [no, setNo] = useState(phone);
  const [data, setData] = useState<NonNullable<Awaited<ReturnType<typeof posAmbilCari>>["data"]> | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const cari = () =>
    start(async () => {
      const r = await posAmbilCari(no);
      setMsg(r.ok ? null : { ok: false, text: r.message ?? "Gagal." });
      setData(r.data ?? null);
    });
  const serah = (kind: "preorder" | "stringing" | "order", ref: string) =>
    start(async () => {
      const r = await posAmbilSerah({ cashierId: userId, kind, ref });
      setMsg({ ok: r.ok, text: r.message ?? "" });
      if (r.ok) {
        const d = await posAmbilCari(no);
        setData(d.data ?? null);
      }
    });
  const PO_LABEL: Record<string, string> = { DP_PAID: "DP dibayar · menunggu barang", WAITING_LUNAS: "Menunggu pelunasan", LUNAS: "Lunas" };
  const SF_LABEL: Record<string, string> = { antri: "Antre", dikerjakan: "Sedang dikerjakan", selesai: "Selesai · siap diambil" };
  const list = jenis === "po" ? [...(data?.preorders ?? []), ...(data?.orders ?? [])] : data?.stringing;
  return (
    <Modal title={jenis === "po" ? "Ambil pre-order / pesanan" : "Ambil raket stringing"} onClose={onClose}>
      <div className="mb-3 flex gap-2">
        <input autoFocus value={no} onChange={(e) => setNo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && cari()} inputMode="tel" placeholder="No. WA pelanggan" className="h-11 min-w-0 flex-1 rounded-md bg-muted px-3 text-14 outline-none" />
        <SubmitButton polos loading={!!pending} disabled={pending || !no.trim()} onClick={cari} className="h-11 rounded-md bg-primary px-4 font-semibold text-primary-foreground disabled:opacity-40">Cari</SubmitButton>
      </div>
      {msg && <p className={`mb-2 text-12 ${msg.ok ? "text-success" : "text-destructive"}`}>{msg.text}</p>}
      {data && !list?.length && <p className="text-14 text-muted-foreground">Tidak ada {jenis === "po" ? "pre-order aktif" : "raket stringing yang belum diambil"} untuk nomor ini.</p>}
      <div className="space-y-2">
        {jenis === "po" &&
          data?.orders?.map((o) => (
            <div key={o.sn} className="rounded-md border p-3 text-14">
              <p className="font-semibold">{o.produk}</p>
              <p className="text-12 text-muted-foreground">{o.sn} · {o.nama} · Tirtonic {o.cabang} · lunas {rp(o.total)}</p>
              <p className="text-12">Pesanan chat · siap diambil</p>
              <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => serah("order", o.sn)} className="mt-2 h-10 w-full rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-40">Serahkan ke pelanggan</SubmitButton>
            </div>
          ))}
        {jenis === "po"
          ? data?.preorders.map((o) => {
              const siap = o.status === "LUNAS" && o.tiba;
              return (
                <div key={o.sn} className="rounded-md border p-3 text-14">
                  <p className="font-semibold">{o.qty}× {o.produk}</p>
                  <p className="text-12 text-muted-foreground">{o.sn} · {o.nama} · total {rp(o.total)} · DP {rp(o.dp)}</p>
                  <p className="text-12">{PO_LABEL[o.status] ?? o.status}{o.status !== "LUNAS" && o.kekurangan ? ` · kekurangan ${rp(o.kekurangan)}` : ""}{!o.tiba ? ` · barang belum tiba${o.estimasi ? ` (${o.estimasi})` : ""}` : ""}</p>
                  {o.status === "WAITING_LUNAS" && <p className="text-12 text-warning">Pelanggan lunasi dulu lewat link pelunasan dari tirtonic.com (WA), baru bisa diserahkan.</p>}
                  {siap && <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => serah("preorder", o.sn)} className="mt-2 h-10 w-full rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-40">Serahkan ke pelanggan</SubmitButton>}
                </div>
              );
            })
          : data?.stringing.map((o) => (
              <div key={o.id} className="rounded-md border p-3 text-14">
                <p className="font-semibold">{o.raket ?? "Raket"} · {o.senar ?? "senar"}{o.tension ? ` · ${o.tension}` : ""}</p>
                <p className="text-12 text-muted-foreground">Kode {o.kode} · {o.nama ?? "—"} · {o.cabang}{o.stringer ? ` · ${o.stringer}` : ""}{o.harga ? ` · ${rp(o.harga)}` : ""}</p>
                <p className="text-12">{SF_LABEL[o.status] ?? o.status}</p>
                {o.status === "selesai" && <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => serah("stringing", o.id)} className="mt-2 h-10 w-full rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-40">Raket sudah diambil</SubmitButton>}
              </div>
            ))}
      </div>
    </Modal>
  );
}

const PLATFORM_NOTA: Record<string, string> = { SHOPEE: "Shopee", TOKOPEDIA: "Tokopedia", WEBSITE: "Website", BLIBLI: "Blibli" };
const KODE_ONLINE: Record<string, string> = { SHOPEE: "SHPP", TOKOPEDIA: "TKPD", WEBSITE: "WEB" }; // pojok kiri atas nota online
type NotaOnline = Awaited<ReturnType<typeof posNotaOnline>>[number];

/** Nota pesanan online cabang ini (admin reply nama cabang di grup WA). Potongan = selisih harga barang − dibayar (ongkir tidak masuk nota). */
function OnlineModal({ list, onClose, onPick }: { list: NotaOnline[]; onClose: () => void; onPick: (o: NotaOnline & { sub: number; potong: number }) => void }) {
  return (
    <Modal title="Nota online" onClose={onClose}>
      {list.length === 0 && <p className="text-14 text-muted-foreground">Belum ada pesanan online untuk cabang ini. Admin reply notifikasi pesanan di grup WA dengan nama cabang.</p>}
      <div className="space-y-2">
        {list.map((o) => {
          const sub = o.lines.reduce((n, l) => n + l.price * l.qty, 0);
          const potong = Math.max(0, sub - o.total);
          return (
            <div key={o.id} className={`rounded-md border p-3 text-14 ${o.notaAt ? "opacity-60" : ""}`}>
              <div className="flex items-center justify-between gap-2">
                <b>{PLATFORM_NOTA[o.platform] ?? o.platform} · {o.orderSn}</b>
                <button onClick={() => onPick({ ...o, sub, potong })} className="rounded-md border bg-background px-3 py-1.5 font-semibold hover:bg-muted">{o.notaAt ? "Cetak ulang" : "Cetak"}</button>
              </div>
              <p className="text-muted-foreground">{o.buyer ?? "-"} · {new Date(o.orderedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
              {o.lines.map((l, k) => <p key={k}>{l.qty}x {l.name}</p>)}
              <p className="mt-1 font-semibold">{rp(sub - potong)}{o.notaAt ? " · sudah dicetak" : ""}</p>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

function CetakModal({ onClose, onPick }: { onClose: () => void; onPick: (s: StrukData) => void }) {
  const hariIni = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const [tanggal, setTanggal] = useState(hariIni);
  const [q, setQ] = useState("");
  const cari = useDeferredValue(q);
  const [list, setList] = useState<Awaited<ReturnType<typeof posNotaTerakhir>> | null>(null);
  const [buka, setBuka] = useState<string | null>(null);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof posNota>>>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    let batal = false;
    posNotaTerakhir({ tanggal, q: cari }).then((l) => !batal && setList(l)).catch(() => !batal && setList([]));
    return () => { batal = true; };
  }, [tanggal, cari]);
  const lihat = (no: string) => {
    if (buka === no) return setBuka(null);
    setBuka(no);
    setDetail(null);
    start(async () => setDetail(await posNota(no)));
  };
  const jam = (d: Date | string) => new Date(d).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
  const jumlah = list?.reduce((n, x) => n + x.total, 0) ?? 0;
  return (
    <Modal title="Riwayat transaksi" onClose={onClose}>
      <div className="mb-3 flex gap-2">
        <input type="date" value={tanggal} max={hariIni} onChange={(e) => setTanggal(e.target.value)} disabled={!!q.trim()} className="h-10 rounded-md bg-muted px-3 text-14 outline-none disabled:opacity-40" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari no. nota / nama / no. WA" className="h-10 min-w-0 flex-1 rounded-md bg-muted px-3 text-14 outline-none" />
      </div>
      {!list && <p className="text-14 text-muted-foreground">Memuat…</p>}
      {list?.length === 0 && <p className="text-14 text-muted-foreground">Tidak ada transaksi.</p>}
      {!!list?.length && <p className="mb-2 text-12 text-muted-foreground">{list.length} transaksi · {rp(jumlah)}</p>}
      <div className="space-y-1">
        {list?.map((n) => (
          <div key={n.notaNo} className="rounded-md border">
            <button onClick={() => lihat(n.notaNo!)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-14 hover:bg-muted">
              <span className="min-w-0">
                <b>{n.notaNo}</b> · {q.trim() ? new Date(n.soldAt).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short" }) + " " : ""}{jam(n.soldAt)}
                <span className="block truncate text-12 text-muted-foreground">{n.customer ?? n.phone ?? "—"} · Kasir {n.employee} · {(n.payments as { method: string }[] | null)?.map((p) => p.method).join(", ")}</span>
              </span>
              <b className="shrink-0">{rp(n.total)}</b>
            </button>
            {buka === n.notaNo && (
              <div className="border-t px-3 py-2 text-14">
                {!detail ? (
                  <p className="text-muted-foreground">Memuat…</p>
                ) : (
                  <>
                    {detail.lines.map((l, k) => (
                      <div key={k} className="flex justify-between gap-3"><span className="min-w-0 truncate">{fmtQty(l.qty)}× {l.name}</span><span>{rp(nilaiBaris(l.price, l.qty))}</span></div>
                    ))}
                    {detail.discountNote && <p className="mt-1 text-12 text-success">{detail.discountNote}</p>}
                    <SubmitButton polos loading={!!pending} disabled={pending} onClick={() => onPick(keStruk(detail))} className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary text-14 font-semibold text-primary-foreground"><Printer className="h-4 w-4" /> Cetak ulang struk</SubmitButton>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** Tutup kasir: hitung kas buta (angka sistem tidak ditampilkan ke kasir) + rekap EDC/QRIS/transfer dikirim otomatis. */
function ShiftModal({ userId, ditahan, onClose, onDone }: { userId: string; ditahan: number; onClose: () => void; onDone: () => void }) {
  const [uang, setUang] = useState("");
  const [catatan, setCatatan] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <Modal title="Tutup kasir" onClose={onClose}>
      {msg?.ok ? (
        <div className="space-y-3 text-center">
          <p className="text-16 font-semibold text-success">{msg.text}</p>
          <button autoFocus onClick={onDone} className="h-11 w-full rounded-md bg-primary font-semibold text-primary-foreground">Keluar pengguna</button>
        </div>
      ) : (
        <div className="space-y-3">
          {ditahan > 0 && <p className="rounded-md bg-warning/15 px-3 py-2 text-14 text-warning">Masih ada {ditahan} pesanan ditahan (belum dibayar, tidak masuk laporan). Pesanan tetap tersimpan di kasir ini untuk shift berikutnya.</p>}
          <p className="text-14 text-muted-foreground">Hitung uang tunai hasil penjualan di laci (modal tidak ikut dihitung), lalu isi totalnya. Angka sistem tidak ditampilkan. Hasilnya, beserta semua transaksi EDC, QRIS & transfer, langsung dikirim ke Kepala Toko, Owner & Finance.</p>
          <input autoFocus value={uang ? Number(uang).toLocaleString("id-ID") : ""} onChange={(e) => setUang(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="Uang tunai di laci (Rp)" className="h-14 w-full rounded-md border-2 px-3 text-24 font-bold outline-none" />
          <input value={catatan} onChange={(e) => setCatatan(e.target.value)} placeholder="Catatan (opsional)" className="h-11 w-full rounded-md bg-muted px-3 text-14 outline-none" />
          {msg && <p className="text-12 text-destructive">{msg.text}</p>}
          <SubmitButton polos loading={!!pending}
            disabled={!uang || pending}
            onClick={() => start(async () => { const r = await posTutupShift({ userId, hitung: Number(uang), catatan }); setMsg({ ok: r.ok, text: r.message ?? "" }); })}
            className="h-12 w-full rounded-md bg-primary font-semibold text-primary-foreground disabled:opacity-40"
          >
            Tutup kasir & kirim laporan
          </SubmitButton>
        </div>
      )}
    </Modal>
  );
}

function PickUser({ branch, users, onPick, onLogout }: { branch: { name: string }; users: User[]; onPick: (u: User) => void; onLogout: () => void }) {
  return (
    <div className="min-h-screen bg-muted p-12">
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-24 font-bold">Pilih pengguna</h1>
          <p className="text-16 text-muted-foreground">{branch.name}</p>
        </div>
        <button onClick={onLogout} className="flex items-center gap-1.5 text-14 text-muted-foreground"><LogOut className="h-4 w-4" /> Keluar mesin</button>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {users.map((u) => (
          <button key={u.id} onClick={() => onPick(u)} className="flex flex-col items-center gap-1 rounded-lg border bg-background p-5 hover:border-foreground">
            <span className="mb-1 grid h-16 w-16 place-items-center rounded-full bg-primary text-24 font-semibold text-primary-foreground">{initials(u.name)}</span>
            <span className="text-16 font-semibold">{u.name}</span>
            <span className="text-12 text-muted-foreground">{u.role}</span>
          </button>
        ))}
        {users.length === 0 && <p className="text-muted-foreground">Belum ada karyawan aktif di cabang ini.</p>}
      </div>
    </div>
  );
}

const CACHE = "pos-katalog-v3";
type Cat = ReturnType<typeof useCatalog>;

function useCatalog() {
  // Tampil instan dari cache perangkat, lalu segarkan dari server di belakang.
  const [cat, setCat] = useState<PosCatalog | null>(() => {
    try {
      const c = typeof localStorage === "undefined" ? null : localStorage.getItem(CACHE);
      return c ? JSON.parse(c) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    posCatalog()
      .then((fresh) => {
        setCat(fresh);
        try {
          localStorage.setItem(CACHE, JSON.stringify(fresh));
        } catch {}
      })
      .catch(() => {});
  }, []);
  const items = cat?.items ?? null;
  const bySku = useMemo(() => new Map((items ?? []).map((p) => [p.sku.toLowerCase(), p])), [items]);
  return { items, bySku, branchStock: cat?.branchStock ?? false };
}

function CatalogPanel({ cat, terlaris, onAdd, userId }: { cat: Cat; terlaris: string[]; onAdd: (p: Addable) => boolean; userId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const { items, bySku, branchStock } = cat;
  const [q, setQ] = useState(""); // teks cari (ditunda); isi kolom tidak di-render ulang tiap huruf, supaya scan cepat di iMin
  const [kat, setKat] = useState<(typeof KATEGORI)[number]>("Semua");
  // ponytail: gambar 60 kartu dulu (iMin berat kalau ribuan kartu+foto); cari/scan tetap ke semua barang.
  const [batas, setBatas] = useState(60);
  useEffect(() => setBatas(60), [q, kat]);
  const [varian, setVarian] = useState<PosCatalogItem[] | null>(null);
  const [kb, setKb] = useState(false); // keyboard layar hanya kalau diminta
  const [flash, setFlash] = useState<Flash>(null);
  const [isiHarga, setIsiHarga] = useState<Addable | null>(null); // barang belum berharga → kasir isi manual
  const dq = useDeferredValue(q);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tags = useRef<string[]>([]);
  const tagTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const clear = () => {
    clearTimeout(typing.current);
    if (ref.current) ref.current.value = "";
    setQ("");
  };

  // Scanner = keyboard: kolom cari selalu fokus bila tak ada field lain yang aktif.
  useEffect(() => {
    const t = setInterval(() => {
      const a = document.activeElement;
      if (!a || a === document.body) ref.current?.focus();
    }, 500);
    return () => clearInterval(t);
  }, []);

  // Barang sama beda varian (ukuran/grip/gauge) = 1 kartu; ketuk → pilih varian.
  const groups = useMemo(() => {
    if (!items) return [];
    const words = dq.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const m = new Map<string, PosCatalogItem[]>();
    for (const p of items) {
      if (kat !== "Semua" && kategori(p.name) !== kat) continue;
      if (words.length && !words.every((w) => `${p.name} ${p.sku} ${p.variant ?? ""}`.toLowerCase().includes(w))) continue;
      const k = baseName(p).toLowerCase();
      (m.get(k) ?? m.set(k, []).get(k)!).push(p);
    }
    return [...m.values()];
  }, [items, dq, kat]);
  const laris = terlaris.map((s) => bySku.get(s.toLowerCase())).filter((p): p is PosCatalogItem => !!p);

  function pick(p: Addable) {
    if (p.price <= 0 && !p.sku.startsWith("JASA-")) {
      beep(false);
      setIsiHarga(p);
      return;
    }
    onAdd(p);
    beep(true);
    setFlash({ ok: true, title: `Ditambahkan: ${p.name}`, sub: rp(p.price) });
  }

  // Stiker RFID dikumpulkan sebentar (sapuan bisa membaca banyak sekaligus), lalu dicari barangnya.
  async function flushTags() {
    const list = [...new Set(tags.current)];
    tags.current = [];
    if (!list.length) return;
    try {
      const found = await posTags(list);
      const sku = new Map(found.map((t) => [t.epc, t.sku]));
      let added = 0;
      const tanpaHarga: string[] = [];
      for (const epc of list) {
        const p = sku.has(epc) ? (bySku.get(sku.get(epc)!.toLowerCase()) ?? (await posLookup(sku.get(epc)!))) : null;
        if (!p) continue;
        if (onAdd({ ...p, epc })) added++;
        else tanpaHarga.push(p.name);
      }
      if (tanpaHarga.length) {
        // Dulu dihitung "masuk" padahal add() menolak barang tanpa harga → keranjang kosong tapi pesan sukses.
        beep(false);
        setFlash({ ok: false, title: `${[...new Set(tanpaHarga)].join(", ")}: harga belum ada`, sub: `Isi harga di Akuntansi → Harga Toko dulu.${added ? ` ${added} barang lain masuk keranjang.` : ""}` });
        return;
      }
      const miss = list.length - added;
      beep(!miss);
      setFlash(miss ? { ok: false, title: `${miss} stiker belum dipasangkan ke barang`, sub: added ? `${added} barang masuk keranjang.` : "Pasangkan di Tirtonichub → Pasangkan Tag, atau scan barcode-nya." } : { ok: true, title: `${added} barang dari stiker RFID`, sub: "Stiker yang sama tidak dihitung dua kali." });
    } catch {
      beep(false);
      setFlash({ ok: false, title: "Gagal membaca stiker", sub: "Cek koneksi, lalu scan ulang." });
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = (ref.current?.value ?? "").trim();
    if (isTag(c)) {
      clear();
      tags.current.push(c.toUpperCase());
      clearTimeout(tagTimer.current);
      tagTimer.current = setTimeout(flushTags, 300);
      return;
    }
    if (!c) return;
    // Enter / scan: SKU persis → langsung masuk keranjang. Bukan SKU → biarkan jadi pencarian.
    const hit = bySku.get(c.toLowerCase()) ?? (items ? null : await posLookup(c));
    if (hit) {
      clear();
      return pick(hit);
    }
    // Daftar belum ikut teks terakhir (cari ditunda) → hitung langsung.
    const words = c.toLowerCase().split(/\s+/);
    const now = (items ?? []).filter((p) => words.every((w) => `${p.name} ${p.sku} ${p.variant ?? ""}`.toLowerCase().includes(w)));
    if (now.length === 1) {
      clear();
      return pick(now[0]);
    }
    setQ(c);
    if (now.length === 0) {
      beep(false);
      setFlash({ ok: false, title: `"${c}" tidak ditemukan di Produk Master`, sub: "Cek label SKU, atau cari pakai nama. Barcode tak dikenal? Laporkan ke Stockroom." });
    }
  }

  const stokChips = (p: PosCatalogItem) =>
    p.stocks.length > 0 && (
      <div className="flex flex-wrap gap-1">
        {p.stocks.map((x) => (
          <span key={x.label} className={`rounded-full px-2 py-0.5 text-12 tabular-nums ${x.mine ? "bg-primary text-primary-foreground" : x.stock > 0 ? "bg-muted text-foreground" : "bg-muted text-muted-foreground opacity-60"}`}>
            {x.label} {x.stock}
          </span>
        ))}
      </div>
    );

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3 bg-muted p-6">
      {isiHarga && (
        <IsiHargaModal
          p={isiHarga}
          userId={userId}
          onClose={() => setIsiHarga(null)}
          onDone={(price) => {
            const c = bySku.get(isiHarga.sku.toLowerCase());
            if (c) c.price = price; // ponytail: katalog di perangkat ikut harga baru tanpa muat ulang
            setIsiHarga(null);
            pick({ ...isiHarga, price });
          }}
        />
      )}
      <form onSubmit={submit} className="flex h-[52px] items-center gap-3 rounded-md border bg-background px-4">
        <ScanBarcode className="h-5 w-5 text-muted-foreground" />
        <input
          id="pos-cari"
          ref={ref}
          autoFocus
          defaultValue=""
          inputMode={kb ? "text" : "none"}
          autoComplete="off"
          onChange={(e) => {
            const v = e.target.value;
            clearTimeout(typing.current);
            // Ketikan reader/scanner tidak memicu pencarian; hanya ketikan manual yang berhenti sebentar.
            typing.current = setTimeout(() => !isTag(v.trim()) && setQ(v), 250);
          }}
          onBlur={() => setKb(false)}
          placeholder="Scan barcode / stiker RFID, atau cari nama / SKU  ( / )"
          className="h-full flex-1 bg-transparent text-16 outline-none"
        />
        {q && <button type="button" onClick={clear} aria-label="Hapus pencarian"><X className="h-4 w-4 text-muted-foreground" /></button>}
        <button
          type="button"
          aria-label="Tampilkan keyboard"
          aria-pressed={kb}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => {
            const el = ref.current;
            if (!el) return;
            // inputMode baru terpakai setelah fokus ulang.
            el.blur();
            el.inputMode = "text";
            el.focus();
            setKb(true);
          }}
          className={`grid h-9 w-9 place-items-center rounded-md ${kb ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
        >
          <Keyboard className="h-5 w-5" />
        </button>
        <span className="rounded-sm bg-success/10 px-2 py-1 text-12 font-medium text-success">{items ? "Scanner siap" : "Memuat barang…"}</span>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {KATEGORI.map((k) => (
          <button key={k} onClick={() => setKat(k)} className={`rounded-full border px-3 py-1 text-14 ${kat === k ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>{k}</button>
        ))}
      </div>
      {laris.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-12">
          <span className="text-muted-foreground">Terlaris hari ini:</span>
          {laris.map((p) => (
            <button key={p.sku} onClick={() => pick(p)} className="rounded-full border bg-background px-3 py-1">{p.name.slice(0, 30)} · {rp(p.price)}</button>
          ))}
        </div>
      )}
      {flash && (
        <div className={`flex items-center gap-3 rounded-lg px-5 py-3 ${flash.ok ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}>
          {flash.ok ? <CircleCheck className="h-6 w-6 shrink-0" /> : <CircleAlert className="h-6 w-6 shrink-0" />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-16 font-semibold">{flash.title}</p>
            <p className="text-14">{flash.sub}</p>
          </div>
          <button onClick={() => setFlash(null)}><X className="h-4 w-4" /></button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!items && <p className="py-16 text-center text-14 text-muted-foreground">Memuat barang dari Produk Master…</p>}
        {items && groups.length === 0 && <p className="py-16 text-center text-14 text-muted-foreground">Tidak ada barang cocok.</p>}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
          {groups.slice(0, batas).map((g) => {
            const p = g[0];
            const stok = g.reduce((n, x) => n + x.stock, 0);
            return (
              <button
                key={p.sku}
                onClick={() => (g.length === 1 ? pick(p) : setVarian(g))}
                className="flex flex-col gap-1.5 rounded-lg border bg-background p-2.5 text-left [content-visibility:auto] [contain-intrinsic-size:auto_230px] hover:border-foreground"
              >
                <div className="aspect-square w-full overflow-hidden rounded-md bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element -- foto CDN marketplace, lazy */}
                  {p.img ? <img src={p.img} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" /> : p.sku.startsWith("JASA-") && <img src="/logo-ball.png" alt="" className="m-auto h-full w-1/2 object-contain invert" />}
                </div>
                <p className="line-clamp-2 text-14 font-medium leading-snug">{g.length > 1 ? baseName(p) : p.name}</p>
                <p className="truncate text-12 text-muted-foreground">{g.length > 1 ? `${g.length} varian · ${g.map((x) => x.variant).slice(0, 4).join(" · ")}` : p.variant ?? ""}</p>
                <div className="flex items-center justify-between">
                  <span className="text-14 font-semibold">
                    {p.price > 0 || p.sku.startsWith("JASA-") ? rp(p.price) : <span className="text-12 font-normal text-destructive">Harga belum ada</span>}
                  </span>
                  {!p.sku.startsWith("JASA-") && <span className={`text-12 ${stok <= 0 ? "text-destructive" : stok <= 2 ? "text-warning" : "text-muted-foreground"}`}>{stok <= 0 ? "Habis" : `${branchStock ? "Stok cabang" : "Stok online"} ${stok}`}</span>}
                </div>
                {g.length === 1 && stokChips(p)}
              </button>
            );
          })}
        </div>
        {groups.length > batas && (
          <button onClick={() => setBatas((b) => b + 60)} className="mt-3 w-full rounded-md border py-3 text-14 font-medium">
            Tampilkan lebih banyak ({groups.length - batas} lagi)
          </button>
        )}
      </div>
      {varian && (
        <Modal title={baseName(varian[0])} onClose={() => setVarian(null)}>
          <p className="mb-3 text-14 text-muted-foreground">Pilih varian. Stok cabang lain tetap bisa dijual (diambil dari cabang itu).</p>
          <div className="grid grid-cols-2 gap-2">
            {varian.map((v) => (
              <button key={v.sku} onClick={() => { setVarian(null); pick(v); }} className="flex flex-col gap-1 rounded-md border p-3 text-left hover:border-foreground">
                <b className="text-16">{v.variant ?? v.name}</b>
                <span className="text-12 text-muted-foreground">{rp(v.price)}</span>
                {stokChips(v)}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function Pay(p: {
  total: number;
  method: Method;
  setMethod: (m: Method) => void;
  rows: Baris[];
  setRows: (f: (r: Baris[]) => Baris[]) => void;
  onQrisBaris: (i: number) => void;
  rek: string;
  setRek: (m: string) => void;
  paid: number;
  setPaid: (n: number) => void;
  qrisOn: boolean;
  qris: Qris | null;
  onQris: () => void;
  pending: boolean;
  error: string | null;
  onBack: () => void;
  onTahan: () => void;
  onPay: () => void;
}) {
  const cash = p.method === "Tunai";
  const split = p.method === "Split";
  const qr = p.method === "QRIS";
  const change = p.paid - p.total;
  const quick = [p.total, Math.ceil(p.total / 50_000) * 50_000, Math.ceil(p.total / 100_000) * 100_000, Math.ceil(p.total / 100_000) * 100_000 + 100_000];
  const key = (k: string) => p.setPaid(k === "⌫" ? Math.floor(p.paid / 10) : Number(`${p.paid || ""}${k}`) || 0);
  const sisa = p.total - p.rows.reduce((n, r) => n + r.amount, 0);
  const cekSplit = split ? bagiSplit(p.rows, p.total, OPSI_SPLIT.filter((m) => m !== "Tunai")) : null;
  const splitOk = !!cekSplit && !("error" in cekSplit) && p.rows.every((r) => r.method !== "QRIS" || r.qris?.status === "PAID");
  const ubah = (i: number, x: Partial<Baris>) => p.setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...x, qris: undefined } : r)));
  const ready = !p.pending && (cash ? p.paid >= p.total : split ? splitOk : !qr);
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-10 py-8">
        <div className="flex items-center justify-between gap-3">
          <button onClick={p.onBack} className="text-14 text-muted-foreground">← Kembali ke keranjang</button>
          <button onClick={p.onTahan} disabled={p.pending} className="rounded-md border px-3 py-1.5 text-14 disabled:opacity-40">Tahan, bayar nanti <kbd className="text-12 text-muted-foreground">F8</kbd></button>
        </div>
        <div>
          <p className="text-14 text-muted-foreground">Total tagihan</p>
          <p className="text-[44px] font-bold tracking-tight">{rp(p.total)}</p>
        </div>
        <div className="space-y-3">
          <p className="text-14 font-semibold">Metode bayar</p>
          <div className="grid grid-cols-4 gap-3">
            {METHODS.map((m) => (
              <button key={m} disabled={m === "QRIS" && !p.qrisOn} onClick={() => p.setMethod(m)} className={`rounded-lg border p-4 text-left text-16 font-semibold disabled:opacity-40 ${p.method === m ? "border-primary bg-primary text-primary-foreground" : "bg-background"}`}>
                {m}
                {m === "QRIS" && !p.qrisOn && <span className="block text-12 font-normal">Midtrans belum diatur</span>}
              </button>
            ))}
          </div>
        </div>
        {qr ? (
          <div className="flex flex-col items-center gap-3">
            {!p.qris || p.qris.status === "EXPIRED" ? (
              <SubmitButton polos loading={!!(p.pending)} disabled={p.pending} onClick={p.onQris} className="h-14 rounded-md bg-primary px-8 text-16 font-semibold text-primary-foreground disabled:opacity-40">Tampilkan QRIS</SubmitButton>
            ) : (
              <>
                <QrisView url={p.qris.url} />
                <p className="text-14 text-muted-foreground">{p.qris.status === "PAID" ? "Lunas — menyimpan nota…" : "Menunggu pembayaran… lunas otomatis dari Midtrans (QR juga tampil di layar pembeli)."}</p>
              </>
            )}
          </div>
        ) : split ? (
          <div className="space-y-3">
            <p className="text-14 font-semibold">Pembayaran</p>
            {p.rows.map((r, i) => {
              const kunci = !!r.qris && r.qris.status !== "EXPIRED"; // QRIS sudah dibuat → metode & nominal terkunci
              return (
                <div key={i} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center gap-2">
                    <select disabled={kunci} value={r.method} onChange={(e) => ubah(i, { method: e.target.value })} className="h-11 min-w-0 flex-1 rounded-md bg-muted px-3 text-16 disabled:opacity-60">
                      {OPSI_SPLIT.map((m) => <option key={m} value={m} disabled={m === "QRIS" && !p.qrisOn}>{labelMetode(m)}{m === "QRIS" && !p.qrisOn ? " (Midtrans belum diatur)" : ""}</option>)}
                    </select>
                    <input disabled={kunci} type="number" inputMode="numeric" min={0} value={r.amount || ""} onChange={(e) => ubah(i, { amount: Math.max(0, Math.round(Number(e.target.value)) || 0) })} className="h-11 w-44 rounded-md bg-muted px-3 text-right text-16 font-semibold tabular-nums disabled:opacity-60" />
                    <button disabled={r.qris?.status === "PAID" || p.rows.length === 1} onClick={() => p.setRows((rs) => rs.filter((_, k) => k !== i))} className="h-11 rounded-md px-3 text-14 text-muted-foreground disabled:opacity-30">Hapus</button>
                  </div>
                  {r.method === "QRIS" && (
                    !r.qris || r.qris.status === "EXPIRED" ? (
                      <SubmitButton polos loading={!!(p.pending)} disabled={p.pending || !r.amount} onClick={() => p.onQrisBaris(i)} className="h-11 rounded-md bg-primary px-4 text-14 font-semibold text-primary-foreground disabled:opacity-40">Tampilkan QRIS</SubmitButton>
                    ) : r.qris.status === "PAID" ? (
                      <p className="text-14 font-semibold text-success">QRIS {rp(r.qris.amount)} lunas</p>
                    ) : (
                      <div className="flex items-center gap-3">
                        <QrisView url={r.qris.url} kecil />
                        <p className="text-14 text-muted-foreground">Menunggu pembayaran… (QR juga tampil di layar pembeli)</p>
                      </div>
                    )
                  )}
                </div>
              );
            })}
            <button onClick={() => p.setRows((rs) => [...rs, { method: "Debit BCA", amount: Math.max(0, sisa) }])} className="h-11 rounded-md border px-4 text-14 font-semibold">+ Tambah pembayaran</button>
            <p className="text-16">
              {sisa > 0 ? <>Sisa <b>{rp(sisa)}</b></> : cekSplit && !("error" in cekSplit) && cekSplit.change > 0 ? <span className="font-semibold text-success">Kembalian {rp(cekSplit.change)}</span> : sisa === 0 ? "Pas" : null}
            </p>
            {cekSplit && "error" in cekSplit && sisa <= 0 && <p className="text-14 text-destructive">{cekSplit.error}</p>}
            <p className="text-14 text-muted-foreground">Pastikan tiap pembayaran debit/transfer sudah berhasil (struk EDC / mutasi), lalu tekan Lunas.</p>
          </div>
        ) : cash ? (
          <>
            <div className="space-y-3">
              <p className="text-14 font-semibold">Uang diterima</p>
              <div className="flex h-[72px] items-center rounded-lg border-2 border-foreground px-5 text-[32px] font-bold">{rp(p.paid)}</div>
              {cash && (
                <div className="grid grid-cols-4 gap-2">
                  {[...new Set(quick)].map((n, i) => (
                    <button key={n} onClick={() => p.setPaid(n)} className="rounded-md bg-muted py-3 text-14 font-semibold">{i === 0 ? "Uang pas" : n.toLocaleString("id-ID")}</button>
                  ))}
                </div>
              )}
            </div>
            {p.paid >= p.total && (
              <div className="flex items-center justify-between rounded-lg bg-success/10 px-5 py-4 text-success">
                <span className="text-18 font-semibold">Kembalian</span>
                <span className="text-24 font-bold">{rp(change)}</span>
              </div>
            )}
          </>
        ) : (
          <>
            {PILIHAN[p.method] && (
              <label className="flex items-center gap-3 text-16">
                <span>{p.method === "Transfer" ? "Transfer ke rekening" : `${p.method} lewat EDC bank`}</span>
                <select value={p.rek} onChange={(e) => p.setRek(e.target.value)} className="h-11 rounded-md bg-muted px-3">
                  {PILIHAN[p.method]!.map((m) => <option key={m} value={m}>{p.method === "Transfer" ? AKUN_METODE[m] : m.split(" ").pop()}</option>)}
                </select>
              </label>
            )}
            <p className="text-14 text-muted-foreground">Pastikan pembayaran {p.method === "Transfer" ? `transfer ke ${AKUN_METODE[p.rek]}` : PILIHAN[p.method] ? labelMetode(p.rek) : p.method} sebesar {rp(p.total)} sudah berhasil (struk EDC / mutasi), lalu tekan Lunas.</p>
          </>
        )}
        {p.error && <p className="text-14 text-destructive">{p.error}</p>}
      </div>
      <div className="flex w-[420px] shrink-0 flex-col justify-end gap-4 border-l bg-muted p-6">
        {cash && (
          <div className="grid grid-cols-3 gap-2.5">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "⌫"].map((k) => (
              <button key={k} onClick={() => key(k)} className="h-[72px] rounded-md border bg-background text-24 font-semibold">{k}</button>
            ))}
          </div>
        )}
        {!qr && (
          <button disabled={!ready} onClick={p.onPay} className="h-16 rounded-md bg-primary text-18 font-semibold text-primary-foreground disabled:opacity-40">
            {p.pending ? "Menyimpan…" : "Lunas"}
          </button>
        )}
      </div>
    </div>
  );
}


/** Struk thermal 80 mm (area cetak 72 mm) (hitam saja): gaya mesin ketik, garis putus-putus, QR riwayat belanja pelanggan. */
type PosNative = { printStruk?: (html: string) => void; cetakEscpos?: (b64: string) => void; bukaLaci?: () => void };
const posNative = () => (typeof window === "undefined" ? undefined : (window as unknown as { TirtonicPos?: PosNative }).TirtonicPos);
/** Cetak struk: di APK iMin langsung ke printer bawaan (tanpa dialog); di browser lewat window.print(). */
function cetakStruk() {
  const el = document.getElementById("struk");
  const pos = posNative();
  // APK v1.7+: struk sudah berupa perintah printer (ESC/POS) → langsung ke printer, ringan.
  if (el?.dataset.escpos && pos?.cetakEscpos) return pos.cetakEscpos(el.dataset.escpos);
  if (!el || !pos?.printStruk) return window.print();
  // HTML mandiri untuk WebView offscreen di APK: stylesheet halaman + #struk saja.
  const css = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map((n) => n.outerHTML).join("");
  pos.printStruk(`<!doctype html><html><head><meta charset="utf-8">${css}<style>html,body{margin:0;background:#fff}#struk{display:block!important;position:static!important}</style></head><body>${el.outerHTML}</body></html>`);
}

function Struk({ s, alamat }: { s: StrukData; alamat?: string | null }) {
  const t = new Date(s.soldAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
  const no = (s.phone ?? "").replace(/\D/g, "");
  const link = linkRiwayat(s.phone);
  // Sinkron (tanpa await) supaya QR sudah ada saat window.print() dipanggil.
  const qr = useMemo(() => {
    const m = QRCode.create(link, { errorCorrectionLevel: "M" }).modules;
    let d = "";
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
    return { n: m.size, d };
  }, [link]);
  const escpos = useMemo(() => keBase64(strukEscpos(s, alamat)), [s, alamat]);
  const rp = (n: number) => n.toLocaleString("id-ID");
  const dots = (a: string, b: string) => (
    <div className="flex items-baseline gap-0.5"><span>{a}</span><span className="min-w-2 flex-1 -translate-y-[4px] border-b-[2px] border-dotted border-black" /><span className="whitespace-nowrap">{b}</span></div>
  );
  const dash = <p className="my-[9px] border-t-[2px] border-dashed border-black" />;
  return (
    <div id="struk" data-escpos={escpos} className="hidden w-[72mm] bg-white px-[1mm] py-[4mm] text-[12.5px] leading-[1.35] text-black print:block" style={{ fontFamily: '"Courier New", Courier, monospace' }}>
      <style>{`@media print { @page { size: 80mm auto; margin: 0 4mm } body * { visibility: hidden } #struk, #struk * { visibility: visible } #struk { position: absolute; left: 0; top: 0 } }`}</style>
      <div className="flex justify-between font-bold tracking-wide"><span>{s.label ?? "STRUK"}</span><span>No. {s.notaNo}</span></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/struk-logo.png" alt="Tirtonic Tennis Store" className="mx-auto mb-3 mt-2.5 block w-[50%]" />
      {alamat && <p className="text-center text-[10.5px]">{alamatPendek(alamat)}</p>}
      {dash}
      <p className="text-center font-bold">{t}</p>
      <p className="text-center text-[10.5px]">Kasir: {s.cashier}</p>
      {no && <p className="text-center text-[10.5px]">Pelanggan: {no}</p>}
      {dash}
      {s.lines.map((l, i) => (
        <div key={i} className="my-1.5">
          <p>{l.name}</p>
          {l.note && <p>&nbsp;&nbsp;Ket: {l.note}</p>}
          {dots(`\u00a0\u00a0${fmtQty(l.qty)} x ${rp(l.price)}`, rp(nilaiBaris(l.price, l.qty)))}
        </div>
      ))}
      {dash}
      {dots("Subtotal", rp(s.sub))}
      {s.potong > 0 && dots("Potongan", `-${rp(s.potong)}`)}
      <div className="mt-1 flex justify-between text-[17px] font-bold"><span>TOTAL:</span><span>Rp{rp(s.total)}</span></div>
      <div className="mt-1">
        {s.pays.map((p, i) => <div key={i}>{dots(p.method, rp(s.pays.length === 1 && p.method === "Tunai" ? s.paid : p.amount))}</div>)}
        {s.change > 0 && dots("Kembali", rp(s.change))}
      </div>
      {dash}
      {!!s.points && <p className="text-center text-[10.5px]">Poin didapat: +{s.points}</p>}
      <p className="mt-1 text-center text-[11px] font-bold">{SLOGAN_STRUK}</p>
      <svg viewBox={`0 0 ${qr.n} ${qr.n}`} shapeRendering="crispEdges" className="mx-auto mb-0.5 mt-1.5 block w-[32mm]"><path d={qr.d} fill="#000" /></svg>
      <p className="text-center text-[10.5px]">{no.length >= 10 ? "Scan: riwayat belanja & poin kamu" : "tirtonic.com"}</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/struk-terimakasih.png" alt="Thank you!" className="mx-auto mb-1 mt-2 block w-[42%]" />
      <p className="text-center text-[10.5px]">Tukar/retur maks. 7 hari dengan struk ini.<br />Barang belum dipakai &amp; label utuh.</p>
      <div className="mt-2 flex justify-between text-[10.5px] font-bold"><span>WA {WA_ADMIN[0]}</span><span>WA {WA_ADMIN[1]}</span></div>
      <p className="text-center text-[10.5px]">IG {IG_STRUK}</p>
      <p className="text-center text-[10.5px]">www.tirtonic.com</p>
    </div>
  );
}
