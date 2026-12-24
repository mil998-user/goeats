package ec.goeats.socios;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintJob;
import android.print.PrintManager;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

/** What GoEats Socios needs from the phone and no installed plugin gives. Its other half: src/platform/socios.ts */
@CapacitorPlugin(name = "GoEatsPhone")
public class PhonePlugin extends Plugin {

    @PluginMethod
    public void startTracking(PluginCall call) {
        String url = call.getString("url");
        String key = call.getString("key");
        if (url == null || key == null) {
            call.reject("Faltan datos para compartir la ubicación.");
            return;
        }
        if (!TrackingService.isAllowed(getContext())) {
            call.reject("La ubicación no está permitida.");
            return;
        }
        Intent intent = new Intent(getContext(), TrackingService.class).putExtra(TrackingService.EXTRA_URL, url).putExtra(TrackingService.EXTRA_KEY, key);
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            call.resolve();
        } catch (RuntimeException e) {
            // Android 12 and later refuse it when the app is not in view. The page asks again when it is
            call.reject("Abre GoEats Socios para compartir tu ubicación.", e);
        }
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        getContext().stopService(new Intent(getContext(), TrackingService.class));
        call.resolve();
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity()
            .runOnUiThread(() -> {
                if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                call.resolve();
            });
    }

    /** window.print() does nothing inside an app. Answers when the print window closes: printed is false if it was cancelled */
    @PluginMethod
    public void printPage(PluginCall call) {
        String name = call.getString("name", "GoEats");
        getActivity()
            .runOnUiThread(() -> {
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (manager == null) {
                    call.reject("Este equipo no puede imprimir.");
                    return;
                }
                PrintJob[] job = new PrintJob[1];
                PrintDocumentAdapter page = getBridge().getWebView().createPrintDocumentAdapter(name);
                PrintDocumentAdapter watched = new PrintDocumentAdapter() {
                    @Override
                    public void onStart() {
                        page.onStart();
                    }

                    @Override
                    public void onLayout(PrintAttributes before, PrintAttributes now, CancellationSignal cancel, LayoutResultCallback callback, Bundle extras) {
                        page.onLayout(before, now, cancel, callback, extras);
                    }

                    @Override
                    public void onWrite(PageRange[] pages, ParcelFileDescriptor destination, CancellationSignal cancel, WriteResultCallback callback) {
                        page.onWrite(pages, destination, cancel, callback);
                    }

                    @Override
                    public void onFinish() {
                        page.onFinish();
                        // The state of the job changes a moment after the window closes
                        new Handler(Looper.getMainLooper()).postDelayed(
                            () -> call.resolve(new JSObject().put("printed", job[0] != null && !job[0].isCancelled() && !job[0].isFailed())),
                            600
                        );
                    }
                };
                try {
                    job[0] = manager.print(name, watched, new PrintAttributes.Builder().build());
                } catch (RuntimeException e) {
                    call.reject("No se pudo abrir la impresión.", e);
                }
            });
    }

    /** The person chooses where to save it, so it needs no permission */
    @PluginMethod
    public void saveFile(PluginCall call) {
        if (call.getString("data") == null) {
            call.reject("El archivo llegó vacío.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "GoEats"));
        startActivityForResult(call, intent, "fileChosen");
    }

    @ActivityCallback
    private void fileChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri place = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || place == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(place)) {
            if (out == null) throw new IOException("no stream");
            out.write(Base64.decode(call.getString("data"), Base64.DEFAULT));
            call.resolve(new JSObject().put("saved", true));
        } catch (IOException | IllegalArgumentException e) {
            call.reject("No se pudo guardar el archivo.", e);
        }
    }

    /** unrestricted: the battery saver does not put the app to sleep */
    @PluginMethod
    public void power(PluginCall call) {
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        call.resolve(new JSObject().put("brand", Build.MANUFACTURER).put("unrestricted", power.isIgnoringBatteryOptimizations(getContext().getPackageName())));
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        call.resolve();
    }
}
