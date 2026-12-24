# Robot CCTV (uji Jogja). Portal Bardi = Tuya, video WebRTC tanpa URL stream → buka di Chrome, ambil frame <video>.
# Env: CCTV_TOKEN (wajib, sama dengan di Hub), HUB_URL, CCTV_KAMERA (nama persis di portal, pisah koma),
#      BARDI_EMAIL + BARDI_PASSWORD (opsional; tanpa ini login lewat QR yang tampil di Hub /admin/cctv).
import asyncio, base64, json, os, re, time, urllib.request
from datetime import datetime, timezone
from io import BytesIO

from PIL import Image, ImageDraw, ImageStat
from playwright.async_api import async_playwright
from ultralytics import YOLO

HUB = os.environ.get("HUB_URL") or "http://web:3000"
TOKEN = os.environ.get("CCTV_TOKEN", "")
KAMERA = [k.strip() for k in (os.environ.get("CCTV_KAMERA") or "TRT JOG - Store 2,TRT JOG - Store 3,TRT JOG - Store 4,TRT JOG - Store 5,TRT - JOG 1,TRT JOG - 2,TRT JOG - Koridor,TRT - JOG Depan 1,TRT JOG - Depan 2,TL - JOG Kantor Lama").split(",") if k.strip()]
GRUP = os.environ.get("CCTV_GRUP") or "Tirtonic"
JEDA = float(os.environ.get("CCTV_JEDA") or "2")  # detik antar ambil gambar
URL = "https://ipc.bardi.co.id/playback"

model = YOLO("yolov8n.pt")  # orang (0) + HP (67)
pose = {k: YOLO("yolov8n-pose.pt") for k in KAMERA}  # 1 model per kamera: pelacak (track id) terpisah
HP_MENIT = float(os.environ.get("CCTV_HP_MENIT") or "5")
JEDA_PUTUS = 30  # detik tanpa terlihat pegang HP sebelum kejadian dianggap selesai


def pegang_hp(box, kp, kc, phones):
    """HP terdeteksi di dalam kotak orang, ATAU kedua pergelangan tangan berdekatan di depan badan (pose lihat HP)."""
    x1, y1, x2, y2 = box
    mx, my = (x2 - x1) * 0.1, (y2 - y1) * 0.1
    if any(x1 - mx <= (a + c) / 2 <= x2 + mx and y1 - my <= (b + d) / 2 <= y2 + my for a, b, c, d in phones):
        return True
    # ponytail: aturan pose sederhana (keypoint COCO: 5/6 bahu, 9/10 pergelangan, 11/12 pinggul); ganti model terlatih kalau sudah ada contoh berlabel.
    if min(kc[5], kc[6], kc[9], kc[10], kc[11], kc[12]) < 0.5:
        return False
    bahu, pinggul = (kp[5][1] + kp[6][1]) / 2, (kp[11][1] + kp[12][1]) / 2
    dekat = abs(kp[9][0] - kp[10][0]) + abs(kp[9][1] - kp[10][1]) < 0.25 * (y2 - y1)
    return dekat and min(bahu, pinggul) <= (kp[9][1] + kp[10][1]) / 2 <= max(bahu, pinggul)


def duduk(kp, kc):
    """Paha mendatar: lutut hampir sejajar pinggul (dibanding panjang badan)."""
    if min(kc[5], kc[6], kc[11], kc[12], kc[13], kc[14]) < 0.5:
        return False
    bahu, pinggul, lutut = (kp[5][1] + kp[6][1]) / 2, (kp[11][1] + kp[12][1]) / 2, (kp[13][1] + kp[14][1]) / 2
    return abs(lutut - pinggul) < 0.35 * abs(pinggul - bahu)


def tandai(img, box):
    im = img.copy()
    ImageDraw.Draw(im).rectangle(box, outline=(255, 40, 40), width=3)
    buf = BytesIO()
    im.save(buf, "JPEG", quality=75)
    return base64.b64encode(buf.getvalue()).decode()


S = {}  # (kamera, track id) → kejadian berjalan


def cek_hp(k, img, det, t):
    phones = [b.tolist() for b, c in zip(det.boxes.xyxy, det.boxes.cls) if int(c) == 67]
    r = pose[k].track(img, persist=True, conf=0.4, verbose=False)[0]
    if r.boxes is None or r.boxes.id is None or r.keypoints is None:
        return
    for box, tid, kp, kc in zip(r.boxes.xyxy.tolist(), r.boxes.id.int().tolist(), r.keypoints.xy.tolist(), r.keypoints.conf.tolist()):
        if not pegang_hp(box, kp, kc, phones):
            continue
        e = S.setdefault((k, tid), {"id": f"{k}-{tid}-{int(t)}", "mulai": t, "akhir": t, "n": 0, "duduk": 0, "foto": [], "kirim": False})
        e["akhir"], e["n"], e["duduk"] = t, e["n"] + 1, e["duduk"] + duduk(kp, kc)
        dur = t - e["mulai"]
        batas = HP_MENIT * 60
        if (len(e["foto"]) == 0) or (len(e["foto"]) == 1 and dur >= batas / 2) or (len(e["foto"]) == 2 and dur >= batas):
            e["foto"].append(tandai(img, box))
        if not e["kirim"] and dur >= batas:
            e["kirim"] = True
            lapor_hp(k, e, e["foto"])
    for key in [x for x, e in S.items() if x[0] == k and t - e["akhir"] > JEDA_PUTUS]:
        e = S.pop(key)
        if e["kirim"]:
            lapor_hp(k, e, None)  # perbarui durasi akhir


def lapor_hp(k, e, foto):
    item = {"id": e["id"], "kamera": k, "mulai": datetime.fromtimestamp(e["mulai"], timezone.utc).isoformat(), "detik": e["akhir"] - e["mulai"], "duduk": e["duduk"] > e["n"] / 2}
    if foto:
        item["foto"] = foto
    kirim({"status": {"login": True}, "kejadian": [item]})


def kirim(body):
    req = urllib.request.Request(HUB + "/api/cctv/ingest", data=json.dumps(body).encode(), headers={"content-type": "application/json", "authorization": "Bearer " + TOKEN})
    try:
        urllib.request.urlopen(req, timeout=60).read()
    except Exception as e:
        print("lapor ke Hub gagal:", e, flush=True)


async def login(page):
    """Tunggu sampai daftar perangkat muncul. Selama belum login: kirim screenshot (QR) ke Hub tiap 10 detik."""
    for i in range(360):  # ~1 jam
        # Sudah login = tab "Share" ada (daftar rumah bisa masih tertutup).
        if await page.get_by_text("Share", exact=True).count():
            return True
        if i == 2 and os.environ.get("BARDI_PASSWORD"):
            try:
                await page.locator("input:not([type=password]):visible").first.fill(os.environ["BARDI_EMAIL"])
                await page.locator("input[type=password]:visible").first.fill(os.environ["BARDI_PASSWORD"])
                await page.keyboard.press("Enter")
            except Exception as e:
                print("login otomatis gagal:", e, flush=True)
        shot = await page.screenshot(type="jpeg", quality=70)
        kirim({"status": {"login": False, "pesan": "menunggu login"}, "layar": base64.b64encode(shot).decode()})
        await page.wait_for_timeout(10_000)
    return False


async def buka(page, kamera):
    await page.goto(URL, wait_until="domcontentloaded")
    await page.wait_for_timeout(5000)
    if not await login(page):
        raise RuntimeError("belum login 1 jam")
    if not await page.get_by_text(GRUP).count():
        await page.get_by_text("My Home").first.click()  # buka daftar rumah
        await page.wait_for_timeout(2000)
    if not await page.get_by_text(kamera[0], exact=True).count():  # grup belum terbuka (klik lagi = menutup)
        await page.get_by_text(GRUP).first.click()
        await page.wait_for_timeout(1500)
    for k in kamera:
        for coba in range(3):  # daftar bisa digambar ulang → elemen lepas; ambil ulang
            try:
                el = page.get_by_text(k, exact=True).first
                await el.scroll_into_view_if_needed(timeout=5000)
                await el.dblclick(timeout=5000)
                break
            except Exception as e:
                print("klik", k, "gagal:", str(e)[:80], flush=True)
                await page.wait_for_timeout(1500)
        await page.wait_for_timeout(3000)
    await page.wait_for_timeout(8000)


# Nama kamera dicari dari teks kotak video (naik ke induk), bukan urutan slot: kamera offline tidak menggeser pemetaan.
AMBIL = """(nama) => [...document.querySelectorAll('video')].map(v => {
  if (!v.videoWidth) return null;
  let el = v, k = null;
  for (let i = 0; i < 8 && el && !k; i++, el = el.parentElement) {
    const t = el.innerText || '';
    k = nama.filter(n => t.includes(n)).sort((a, b) => b.length - a.length)[0] || null;
    if (nama.filter(n => t.includes(n)).length > 1) { k = null; break; }  // sudah naik terlalu tinggi (grid)
  }
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  return { k, t: v.currentTime, img: c.toDataURL('image/jpeg', 0.7) };
})"""


async def jalan():
    # Kunci profil Chrome dari kontainer lama (hostname beda) bikin Chrome menggantung → hapus dulu.
    for f in ("SingletonLock", "SingletonCookie", "SingletonSocket"):
        try:
            os.remove(f"/data/profile/{f}")
        except FileNotFoundError:
            pass
    print("buka Chrome", flush=True)
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context("/data/profile", channel="chrome", headless=False, viewport={"width": 1600, "height": 1000}, args=["--autoplay-policy=no-user-gesture-required", "--no-sandbox", "--disable-gpu", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
        # ponytail: grid portal 4 kotak → 1 tab per 4 kamera.
        grup = [KAMERA[i : i + 4] for i in range(0, len(KAMERA), 4)]
        pages = [ctx.pages[0] if ctx.pages else await ctx.new_page()] + [await ctx.new_page() for _ in grup[1:]]
        for page, kam in zip(pages, grup):
            await buka(page, kam)
            print("kamera dibuka:", kam, flush=True)
        page = pages[0]
        kosong = 0
        mulai, menit, hitung, foto, waktu, diam, hitam = time.time(), None, {}, {}, {}, {}, {}
        while time.time() - mulai < 30 * 60:  # muat ulang portal tiap 30 menit
            frames, kenal = [], set()
            for pg, kam in zip(pages, grup):
                for i, f in enumerate(await pg.evaluate(AMBIL, kam)):
                    if f:
                        f["k"] = f["k"] or (kam[i] if i < len(kam) else None)
                        if f["k"] and f["k"] not in kenal:
                            kenal.add(f["k"])
                            frames.append(f)
            sekarang = datetime.now(timezone.utc).replace(second=0, microsecond=0)
            if menit and sekarang != menit and hitung:
                kirim({"status": {"login": True}, "menit": [{"kamera": k, "at": menit.isoformat(), "maks": max(v), "rata": sum(v) / len(v)} for k, v in hitung.items()], "foto": foto})
                hitung, foto = {}, {}
            menit = sekarang
            kosong = 0 if any(frames) else kosong + 1
            if kosong and kosong % 15 == 0:  # ±30 detik tanpa video → kirim layar supaya kelihatan masalahnya
                shot = await page.screenshot(type="jpeg", quality=60)
                kirim({"status": {"login": True, "pesan": f"video belum tampil ({len(frames)} elemen video)"}, "layar": base64.b64encode(shot).decode()})
                print("video belum tampil", len(frames), flush=True)
            imgs, nama = [], []
            for f in frames:
                k = f["k"]
                diam[k] = diam.get(k, 0) + 1 if waktu.get(k) == f["t"] else 0
                waktu[k] = f["t"]
                im = Image.open(BytesIO(base64.b64decode(f["img"].split(",", 1)[1]))).convert("RGB")
                if max(ImageStat.Stat(im).extrema[0][1], 0) < 12:  # frame hitam (tab di belakang / dekode GPU) → lewati
                    hitam[k] = hitam.get(k, 0) + 1
                    continue
                hitam[k] = 0
                imgs.append(im)
                nama.append(k)
                foto[k] = f["img"].split(",", 1)[1]
            if any(v > 30 for v in hitam.values()):  # ±1 menit hitam terus → muat ulang
                print("frame hitam:", hitam, flush=True)
                break
            if any(v > 15 for v in diam.values()):  # video beku ±30 detik → muat ulang
                print("video beku, muat ulang", flush=True)
                break
            if imgs:
                t = time.time()
                for k, img, r in zip(nama, imgs, model(imgs, classes=[0, 67], conf=0.3, verbose=False)):
                    hitung.setdefault(k, []).append(sum(1 for c in r.boxes.cls if int(c) == 0))
                    cek_hp(k, img, r, t)
            await asyncio.sleep(JEDA)
        await ctx.close()


async def main():
    if not TOKEN:
        print("CCTV_TOKEN kosong: robot diam.", flush=True)
        while True:
            await asyncio.sleep(3600)
    while True:
        try:
            await jalan()
        except Exception as e:
            print("error:", e, flush=True)
            kirim({"status": {"login": True, "pesan": f"error: {str(e)[:150]}"}})
            await asyncio.sleep(30)


asyncio.run(main())
