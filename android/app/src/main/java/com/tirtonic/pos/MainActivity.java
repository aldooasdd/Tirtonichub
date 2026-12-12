package com.tirtonic.pos;

import android.app.Activity;
import android.app.Presentation;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.hardware.display.DisplayManager;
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
import com.imin.printer.PrinterHelper;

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
        try {
            PrinterHelper.getInstance().initPrinterService(this);
        } catch (Throwable ignored) {
            // bukan perangkat iMin / layanan printer tak ada → cetak lewat dialog Android
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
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

    /** Render HTML struk di WebView offscreen → Bitmap → printer iMin, lalu feed & potong. */
    private void printStrukHtml(String html) {
        if (PrinterHelper.getNeoPrinterService() == null) {
            printDialog();
            return;
        }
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
                            PrinterHelper p = PrinterHelper.getInstance();
                            p.printBitmap(bmp, DIAM);
                            p.printAndFeedPaper(100);
                            p.partialCut();
                            v.destroy();
                        }, 200);
                    } catch (Throwable e) {
                        v.destroy();
                        printDialog();
                    }
                }), 500);
            }
        });
        w.loadDataWithBaseURL(BASE + "/pos", html, "text/html", "utf-8", null);
    }

    /** Layar pembeli. Satu proses & profil WebView → BroadcastChannel dari /pos sampai ke sini. */
    private void showLayar() {
        Display[] ds = ((DisplayManager) getSystemService(Context.DISPLAY_SERVICE))
                .getDisplays(DisplayManager.DISPLAY_CATEGORY_PRESENTATION);
        if (ds.length == 0) return;
        layar = new Presentation(this, ds[0]);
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

    @Override
    protected void onDestroy() {
        if (layar != null) layar.dismiss();
        super.onDestroy();
    }
}
