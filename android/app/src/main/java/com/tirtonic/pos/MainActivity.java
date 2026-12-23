package com.tirtonic.pos;

import android.app.Activity;
import android.app.Presentation;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.app.PendingIntent;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import java.io.OutputStream;
import java.util.UUID;
import android.content.Intent;
import android.hardware.display.DisplayManager;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import android.os.Bundle;
import android.print.PrintManager;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.imin.printer.INeoPrinterCallback;
import com.imin.printer.InitPrinterCallback;
import com.imin.printer.PrinterHelper;
import com.device.manager.sdk.DeviceManager;
import com.device.manager.server.aidl.IAsyncCallback;

/**
 * Pembungkus kasir iMin: layar utama = /pos, layar pembeli (display kedua) = /pos/layar.
 * Isi tetap dari server → update cukup deploy web; APK diganti hanya kalau bagian native berubah.
 */
public class MainActivity extends Activity {
    static final String BASE = "https://tirtonichub.com";

    private WebView web;
    private Presentation layar;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        WebView.enableSlowWholeDocumentDraw(); // WebView offscreen struk digambar utuh, bukan hanya area terlihat
        try { DeviceManager.initialize(getApplicationContext()); } catch (Throwable ignored) {} // layanan perangkat iMin: port laci
        try {
            PrinterHelper.getInstance().initPrinterService(this, new InitPrinterCallback() {
                @Override public void onConnected() { nyalakanPrinter(); }
                @Override public void onDisconnected() { printerSiap = false; }
            });
        } catch (Throwable ignored) {
            // bukan perangkat iMin / layanan printer tak ada → cetak lewat dialog Android
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (android.os.Build.VERSION.SDK_INT >= 31) requestPermissions(new String[]{"android.permission.BLUETOOTH_CONNECT"}, 1);
        CookieManager.getInstance().setAcceptCookie(true);

        web = makeWebView(this);
        // window.print() diabaikan WebView → arahkan ke print Android (cadangan).
        // printStruk(html) → langsung ke printer bawaan iMin lewat SDK, tanpa dialog.
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void print() {
                runOnUiThread(MainActivity.this::printDialog);
            }

            @JavascriptInterface
            public void cetakEscpos(String b64) {
                byte[] data = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
                runOnUiThread(() -> kirimRaw(data, true));
            }

            @JavascriptInterface
            public void bukaLaci() {
                runOnUiThread(MainActivity.this::bukaLaciNative);
            }

            @JavascriptInterface
            public void printStruk(String html) {
                runOnUiThread(() -> printStrukHtml(html));
            }
        }, "TirtonicPos");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView v, String url) {
                v.evaluateJavascript("window.print=function(){TirtonicPos.print()}", null);
            }
        });
        setContentView(web);
        web.loadUrl(BASE + "/pos");
        showLayar();
    }

    private void printDialog() {
        ((PrintManager) getSystemService(Context.PRINT_SERVICE)).print("Struk", web.createPrintDocumentAdapter("Struk"), null);
    }

    private volatile boolean printerSiap = false;

    /** Layanan iMin tersambung → printer wajib di-init dulu, kalau tidak perintah cetak diabaikan diam-diam. */
    private void nyalakanPrinter() {
        try {
            PrinterHelper.getInstance().initPrinter(getPackageName(), LAPOR);
            printerSiap = true;
        } catch (Throwable e) {
            runOnUiThread(() -> info("Init printer gagal: " + e.getMessage()));
        }
    }

    /** Callback yang melaporkan error printer ke layar. */
    final INeoPrinterCallback LAPOR = new INeoPrinterCallback() {
        @Override public void onRunResult(boolean ok) {}
        @Override public void onReturnString(String s) {}
        @Override public void onRaiseException(int code, String msg) { runOnUiThread(() -> info("Printer error " + code + ": " + msg)); }
        @Override public void onPrintResult(int code, String msg) { if (code != 0) runOnUiThread(() -> info("Hasil cetak " + code + ": " + msg)); }
    };

    /** Callback kosong (hasil cetak tidak ditunggu). */
    static final INeoPrinterCallback DIAM = new INeoPrinterCallback() {
        @Override public void onRunResult(boolean ok) {}
        @Override public void onReturnString(String s) {}
        @Override public void onRaiseException(int code, String msg) {}
        @Override public void onPrintResult(int code, String msg) {}
    };

    /** Lebar area cetak printer 80 mm = 576 titik (203 dpi); struk web dirancang 72 mm. */
    static final int LEBAR = 576;
    static final float MM_CSS = 72f * 96f / 25.4f; // 72 mm dalam px CSS

    /** Render HTML struk di WebView offscreen → Bitmap → printer (layanan iMin, atau USB ESC/POS), lalu feed & potong. */
    private void printStrukHtml(String html) {
        info("Menyiapkan struk…");
        WebView w = makeWebView(this);
        w.setBackgroundColor(Color.WHITE);
        w.getSettings().setUseWideViewPort(false);
        w.getSettings().setLoadWithOverviewMode(false);
        float skala = LEBAR / MM_CSS; // 1 px CSS = skala titik printer
        w.setInitialScale(Math.round(skala * 100));
        w.measure(View.MeasureSpec.makeMeasureSpec(LEBAR, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(10, View.MeasureSpec.EXACTLY));
        w.layout(0, 0, LEBAR, 10);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView v, String url) {
                // ponytail: jeda tetap 500 ms untuk logo & font; naikkan kalau logo kadang belum tampil.
                v.postDelayed(() -> v.evaluateJavascript("document.getElementById('struk').getBoundingClientRect().height", h -> {
                    try {
                        int tinggi = Math.round(Float.parseFloat(h) * skala) + 8;
                        v.measure(View.MeasureSpec.makeMeasureSpec(LEBAR, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(tinggi, View.MeasureSpec.EXACTLY));
                        v.layout(0, 0, LEBAR, tinggi);
                        v.postDelayed(() -> {
                            Bitmap bmp = Bitmap.createBitmap(LEBAR, tinggi, Bitmap.Config.ARGB_8888);
                            Canvas c = new Canvas(bmp);
                            c.drawColor(Color.WHITE);
                            v.draw(c);
                            v.destroy();
                            kirimKePrinter(bmp);
                        }, 200);
                    } catch (Throwable e) {
                        v.destroy();
                        info("Struk gagal digambar: " + e.getMessage());
                        printDialog();
                    }
                }), 500);
            }
        });
        w.loadDataWithBaseURL(BASE + "/pos", html, "text/html", "utf-8", null);
    }

    private void info(String m) {
        Toast.makeText(this, m, Toast.LENGTH_LONG).show();
    }

    static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    /** Printer Bluetooth yang sudah dipasangkan (iMin: printer bawaan muncul sebagai printer BT virtual, dipakai Accurate POS). */
    private BluetoothDevice printerBt() {
        try {
            BluetoothAdapter ad = BluetoothAdapter.getDefaultAdapter();
            if (ad == null || !ad.isEnabled()) return null;
            BluetoothDevice pilih = null;
            for (BluetoothDevice d : ad.getBondedDevices()) {
                String n = String.valueOf(d.getName()).toLowerCase();
                int kelas = d.getBluetoothClass() == null ? 0 : d.getBluetoothClass().getMajorDeviceClass();
                if (n.contains("printer") || n.contains("imin") || n.contains("neostra") || kelas == 0x0600) {
                    pilih = d;
                    if (n.contains("inner") || n.contains("imin") || n.contains("neostra")) break;
                }
            }
            return pilih;
        } catch (SecurityException e) {
            return null;
        }
    }

    /** Kirim ESC/POS lewat Bluetooth SPP. null = berhasil; selain itu alasan gagal. */
    private String cetakBt(BluetoothDevice d, byte[] data) {
        BluetoothSocket so = null;
        try {
            so = d.createRfcommSocketToServiceRecord(SPP);
            so.connect();
            OutputStream o = so.getOutputStream();
            for (int i = 0; i < data.length; i += 4096) {
                o.write(data, i, Math.min(4096, data.length - i));
                o.flush();
            }
            Thread.sleep(800); // beri waktu printer menerima sebelum soket ditutup
            return null;
        } catch (Throwable e) {
            return "BT " + d.getName() + ": " + e.getMessage();
        } finally {
            try { if (so != null) so.close(); } catch (Throwable ignored) {}
        }
    }

    /** 1) printer Bluetooth (seperti Accurate POS)  2) layanan printer iMin  3) USB  4) dialog Android. */
    private void kirimKePrinter(Bitmap bmp) {
        BluetoothDevice bt = printerBt();
        if (bt != null) {
            info("Mencetak ke " + bt.getName() + "…");
            new Thread(() -> {
                String gagal = cetakBt(bt, escpos(bmp));
                if (gagal != null) runOnUiThread(() -> { info(gagal); kirimKeSdk(bmp); });
            }).start();
            return;
        }
        kirimKeSdk(bmp);
    }

    /** Kirim byte ESC/POS: 1) layanan printer iMin (sendRAWData)  2) printer Bluetooth  3) USB. */
    private void kirimRaw(byte[] data, boolean struk) {
        try {
            if (PrinterHelper.getNeoPrinterService() != null) {
                if (!printerSiap) nyalakanPrinter();
                if (struk) info("Mencetak struk…");
                PrinterHelper.getInstance().sendRAWData(data, LAPOR);
                return;
            }
        } catch (Throwable e) {
            info("Printer iMin error: " + e.getMessage());
        }
        BluetoothDevice bt = printerBt();
        new Thread(() -> {
            String gagal = bt != null ? cetakBt(bt, data) : "tak ada printer Bluetooth";
            if (gagal == null) return;
            String usb;
            try { usb = cetakUsbRaw(data); } catch (Throwable e) { usb = "USB error " + e.getMessage(); }
            if (usb == null) return;
            String alasan = gagal + "; " + usb;
            runOnUiThread(() -> info("Printer tidak ketemu: " + alasan));
        }).start();
    }

    /** ESC p: pulsa ke laci di port DK printer — pin 2 (m=0) lalu pin 5 (m=1), laci beda merek beda pin. */
    static final byte[] BUKA_LACI = {
        0x1B, 0x40,                                   // ESC @ reset
        0x1B, 0x70, 0x00, 0x32, (byte) 0xFA,          // ESC p pin 2, pulsa 100 ms
        0x1B, 0x70, 0x01, 0x32, (byte) 0xFA,          // ESC p pin 5
        0x10, 0x14, 0x01, 0x00, 0x05,                 // DLE DC4 pin 2 (printer EPPOS/Xprinter klon)
        0x10, 0x14, 0x01, 0x01, 0x05 };               // DLE DC4 pin 5

    /** Buka laci uang lewat semua jalur: port laci iMin (SDK openDrawer + ESC p ke printer bawaan) + printer Bluetooth / USB.
     *  ponytail: hasil tiap jalur selalu ditampilkan (diagnostik uji iMin, v1.10); diamkan lagi kalau laci sudah terbukti jalan. */
    private void bukaLaciNative() {
        bukaLaciPerangkat();
        String sdk = bukaLaciSdk();
        String raw = bukaLaciRawImin();
        BluetoothDevice bt = printerBt();
        new Thread(() -> {
            String gagalBt = bt != null ? cetakBt(bt, BUKA_LACI) : "tak ada printer BT";
            String gagalUsb;
            try { gagalUsb = cetakUsbRaw(BUKA_LACI); } catch (Throwable e) { gagalUsb = "USB error " + e.getMessage(); }
            String hasil = "Laci v" + versi()
                + " | iMin openDrawer: " + (sdk == null ? "OK" : sdk)
                + " | iMin ESC p: " + (raw == null ? "OK" : raw)
                + " | BT" + (bt != null ? " " + bt.getName() : "") + ": " + (gagalBt == null ? "OK" : gagalBt)
                + " | USB: " + (gagalUsb == null ? "terkirim ke " + usbTerakhir : gagalUsb);
            runOnUiThread(() -> info(hasil));
        }).start();
    }

    private String versi() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Throwable e) { return "?"; }
    }

    /** ESC p langsung ke printer bawaan iMin (sendRAWData). null = terkirim. */
    private String bukaLaciRawImin() {
        try {
            if (PrinterHelper.getNeoPrinterService() == null) return "layanan printer tidak ada";
            if (!printerSiap) nyalakanPrinter();
            PrinterHelper.getInstance().sendRAWData(BUKA_LACI, LAPOR);
            return null;
        } catch (Throwable e) {
            return e.getMessage();
        }
    }

    /** Port laci RJ11 di badan iMin: layanan perangkat iMin (IminDeviceLibrary, docs oss-sg.imin.sg SDK 3.2.5).
     *  Ini jalur utama — iMin tanpa layanan printer V2 tidak membuka laci lewat printer. Hasil ditampilkan. */
    private void bukaLaciPerangkat() {
        try {
            DeviceManager dm = DeviceManager.getDeviceManager(getApplicationContext());
            dm.sendAMCommandAsyn("{\"peripheralConfig\":{\"openCashBox\":true}}", new IAsyncCallback.Stub() {
                @Override public void onResult(String r) { runOnUiThread(() -> info("Laci iMin: " + r)); }
            });
        } catch (Throwable e) {
            info("Laci iMin gagal: " + e);
        }
    }

    /** null = perintah terkirim ke port laci iMin; selain itu alasan gagal. */
    private String bukaLaciSdk() {
        try {
            if (PrinterHelper.getNeoPrinterService() == null) return "layanan printer iMin tidak ada";
            if (!printerSiap) nyalakanPrinter();
            PrinterHelper.getInstance().openDrawer();
            return null;
        } catch (Throwable e) {
            return "iMin " + e.getMessage();
        }
    }

    private void kirimKeSdk(Bitmap bmp) {
        try {
            if (PrinterHelper.getNeoPrinterService() != null) {
                PrinterHelper p = PrinterHelper.getInstance();
                if (!printerSiap) nyalakanPrinter();
                int st = p.getPrinterStatus();
                // 0 = normal; selain itu (kertas habis, tutup terbuka, dll.) tetap dicoba tapi kode ditampilkan.
                info(st == 0 ? "Mencetak struk…" : "Mencetak… status printer " + st);
                p.printBitmap(bmp, LAPOR);
                p.printAndFeedPaper(100);
                p.partialCut();
                return;
            }
        } catch (Throwable e) {
            info("Layanan printer iMin error: " + e.getMessage());
        }
        // USB di thread latar: bulkTransfer bisa menunggu lama, jangan bekukan layar.
        new Thread(() -> {
            String usb;
            try { usb = cetakUsb(bmp); } catch (Throwable e) { usb = "error " + e.getMessage(); }
            if (usb == null) return;
            String alasan = usb;
            runOnUiThread(() -> {
                info("Printer tidak ketemu (" + alasan + ") — pakai dialog cetak");
                try { PrinterHelper.getInstance().initPrinterService(this); } catch (Throwable ignored) {}
                printDialog();
            });
        }).start();
    }

    static final String IZIN_USB = "com.tirtonic.pos.USB";

    /** Cetak bitmap lewat printer USB (kelas printer / bulk OUT). null = berhasil; selain itu alasan gagal. */
    private String cetakUsb(Bitmap bmp) {
        return cetakUsbRaw(escpos(bmp));
    }

    String usbTerakhir = "";

    private String cetakUsbRaw(byte[] data) {
        UsbManager um = (UsbManager) getSystemService(Context.USB_SERVICE);
        if (um == null) return "tanpa USB";
        for (UsbDevice d : um.getDeviceList().values()) {
            for (int i = 0; i < d.getInterfaceCount(); i++) {
                UsbInterface itf = d.getInterface(i);
                if (itf.getInterfaceClass() != UsbConstants.USB_CLASS_PRINTER) continue;
                UsbEndpoint out = null;
                for (int e = 0; e < itf.getEndpointCount(); e++) {
                    UsbEndpoint ep = itf.getEndpoint(e);
                    if (ep.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK && ep.getDirection() == UsbConstants.USB_DIR_OUT) out = ep;
                }
                if (out == null) continue;
                if (!um.hasPermission(d)) {
                    int f = android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
                    runOnUiThread(() -> {
                        um.requestPermission(d, PendingIntent.getBroadcast(this, 0, new Intent(IZIN_USB).setPackage(getPackageName()), f));
                        info("Izinkan akses printer (centang 'selalu'), lalu ulangi");
                    });
                    return "minta izin USB " + d.getProductName();
                }
                UsbDeviceConnection con = um.openDevice(d);
                if (con == null) return "gagal buka USB";
                try {
                    con.claimInterface(itf, true);
                    for (int o = 0; o < data.length; o += 16384) {
                        int n = Math.min(16384, data.length - o);
                        byte[] part = new byte[n];
                        System.arraycopy(data, o, part, 0, n);
                        if (con.bulkTransfer(out, part, n, 2000) < 0) return "kirim USB gagal (" + d.getVendorId() + ":" + d.getProductId() + ")";
                    }
                    usbTerakhir = d.getProductName() + " " + d.getVendorId() + ":" + d.getProductId();
                    return null;
                } finally {
                    con.releaseInterface(itf);
                    con.close();
                }
            }
        }
        return "tak ada printer USB";
    }

    /** Bitmap → ESC/POS raster (GS v 0) per pita 128 baris, lalu feed & potong sebagian. */
    static byte[] escpos(Bitmap bmp) {
        int w = bmp.getWidth(), h = bmp.getHeight(), wb = (w + 7) / 8;
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.write(0x1B); o.write(0x40); // ESC @ reset
        int[] px = new int[w];
        for (int y0 = 0; y0 < h; y0 += 128) {
            int bh = Math.min(128, h - y0);
            o.write(0x1D); o.write(0x76); o.write(0x30); o.write(0);
            o.write(wb & 0xFF); o.write(wb >> 8); o.write(bh & 0xFF); o.write(bh >> 8);
            for (int y = y0; y < y0 + bh; y++) {
                bmp.getPixels(px, 0, w, 0, y, w, 1);
                for (int xb = 0; xb < wb; xb++) {
                    int b = 0;
                    for (int k = 0; k < 8; k++) {
                        int x = xb * 8 + k;
                        if (x < w) {
                            int c = px[x];
                            int lum = (((c >> 16) & 0xFF) * 30 + ((c >> 8) & 0xFF) * 59 + (c & 0xFF) * 11) / 100;
                            if (lum < 128) b |= 0x80 >> k;
                        }
                    }
                    o.write(b);
                }
            }
        }
        o.write(0x1B); o.write(0x64); o.write(5); // feed 5 baris
        o.write(0x1D); o.write(0x56); o.write(66); o.write(0); // potong sebagian
        return o.toByteArray();
    }

    /** Layar pembeli. Satu proses & profil WebView → BroadcastChannel dari /pos sampai ke sini. */
    private void showLayar() {
        if (layar != null && layar.isShowing()) return;
        DisplayManager dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        Display[] ds = dm.getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
        Display tujuan = ds.length > 0 ? ds[0] : null;
        // iMin kadang tidak menandai layar pembeli sebagai "presentation" → pakai layar mana pun selain layar utama.
        if (tujuan == null) for (Display d : dm.getDisplays()) if (d.getDisplayId() != Display.DEFAULT_DISPLAY) { tujuan = d; break; }
        if (tujuan == null) return;
        try {
            if (layar != null) layar.dismiss();
        } catch (Throwable ignored) {}
        layar = new Presentation(this, tujuan);
        WebView w = makeWebView(layar.getContext());
        w.setWebViewClient(new WebViewClient());
        w.loadUrl(BASE + "/pos/layar");
        layar.setContentView(w);
        layar.show();
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private static WebView makeWebView(Context c) {
        WebView w = new WebView(c);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // video campaign autoplay
        return w;
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        // Layar penuh: sembunyikan status & navigation bar (geser dari tepi untuk memunculkan).
        if (focus) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush(); // sesi kasir tetap login setelah restart
    }

    /** Kembali ke aplikasi (mis. setelah Accurate POS sempat memakai layar pembeli) → ambil alih lagi. */
    @Override
    protected void onResume() {
        super.onResume();
        if (layar == null || !layar.isShowing()) showLayar();
    }

    @Override
    protected void onDestroy() {
        if (layar != null) layar.dismiss();
        super.onDestroy();
    }
}
