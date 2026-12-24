# Robot CCTV (uji Jogja). Portal Bardi = Tuya, video WebRTC tanpa URL stream → buka di Chrome, ambil frame <video>.
# Env: CCTV_TOKEN (wajib, sama dengan di Hub), HUB_URL, CCTV_KAMERA (nama persis di portal, pisah koma),
#      BARDI_EMAIL + BARDI_PASSWORD (opsional; tanpa ini login lewat QR yang tampil di Hub /admin/cctv).
import asyncio, base64, json, os, re, time, urllib.request
from datetime import datetime, timezone
from io import BytesIO

from PIL import Image
from playwright.async_api import async_playwright
from ultralytics import YOLO

HUB = os.environ.get("HUB_URL") or "http://web:3000"
TOKEN = os.environ.get("CCTV_TOKEN", "")
KAMERA = [k.strip() for k in (os.environ.get("CCTV_KAMERA") or "TRT JOG - Store 2,TRT JOG - Store 3,TRT JOG - Store 5,TRT JOG - Depan 2").split(",") if k.strip()]
GRUP = os.environ.get("CCTV_GRUP") or "Tirtonic"
JEDA = float(os.environ.get("CCTV_JEDA") or "2")  # detik antar ambil gambar
URL = "https://ipc.bardi.co.id/playback"

model = YOLO("yolov8n.pt")


def kirim(body):
    req = urllib.request.Request(HUB + "/api/cctv/ingest", data=json.dumps(body).encode(), headers={"content-type": "application/json", "authorization": "Bearer " + TOKEN})
    try:
        urllib.request.urlopen(req, timeout=60).read()
    except Exception as e:
        print("lapor ke Hub gagal:", e, flush=True)


async def login(page):
    """Tunggu sampai daftar perangkat muncul. Selama belum login: kirim screenshot (QR) ke Hub tiap 10 detik."""
    for i in range(360):  # ~1 jam
        if await page.get_by_text("All Devices").count():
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


async def buka(page):
    await page.goto(URL, wait_until="domcontentloaded")
    await page.wait_for_timeout(5000)
    if not await login(page):
        raise RuntimeError("belum login 1 jam")
    await page.get_by_text(GRUP).first.click()
    await page.wait_for_timeout(1500)
    # ponytail: urutan dobel-klik = urutan kotak grid (slot 1..4), dipakai untuk memetakan <video> ke nama kamera.
    for k in KAMERA:
        el = page.get_by_text(k, exact=True).first
        await el.scroll_into_view_if_needed()
        await el.dblclick()
        await page.wait_for_timeout(3000)
    await page.wait_for_timeout(8000)


AMBIL = """() => [...document.querySelectorAll('video')].map(v => {
  if (!v.videoWidth) return null;
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  return { t: v.currentTime, img: c.toDataURL('image/jpeg', 0.7) };
})"""


async def jalan():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context("/data/profile", headless=False, viewport={"width": 1600, "height": 1000}, args=["--autoplay-policy=no-user-gesture-required", "--no-sandbox"])
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        await buka(page)
        mulai, menit, hitung, foto, waktu, diam = time.time(), None, {}, {}, {}, {}
        while time.time() - mulai < 30 * 60:  # muat ulang portal tiap 30 menit
            frames = await page.evaluate(AMBIL)
            sekarang = datetime.now(timezone.utc).replace(second=0, microsecond=0)
            if menit and sekarang != menit and hitung:
                kirim({"status": {"login": True}, "menit": [{"kamera": k, "at": menit.isoformat(), "maks": max(v), "rata": sum(v) / len(v)} for k, v in hitung.items()], "foto": foto})
                hitung, foto = {}, {}
            menit = sekarang
            imgs, nama = [], []
            for i, f in enumerate(frames[: len(KAMERA)]):
                if not f:
                    continue
                k = KAMERA[i]
                diam[k] = diam.get(k, 0) + 1 if waktu.get(k) == f["t"] else 0
                waktu[k] = f["t"]
                imgs.append(Image.open(BytesIO(base64.b64decode(f["img"].split(",", 1)[1]))).convert("RGB"))
                nama.append(k)
                foto[k] = f["img"].split(",", 1)[1]
            if any(v > 15 for v in diam.values()):  # video beku ±30 detik → muat ulang
                print("video beku, muat ulang", flush=True)
                break
            if imgs:
                for k, r in zip(nama, model(imgs, classes=[0], conf=0.35, verbose=False)):
                    hitung.setdefault(k, []).append(len(r.boxes))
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
