package ec.goeats.socios;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sends the position of the driver every 10 seconds, also with the screen off or with Waze in front.
 * It talks to the server on its own, because Android slows the page down when it is not in view.
 * It ends by itself when the server says there is no order on the way.
 */
public class TrackingService extends Service implements LocationListener {

    static final String EXTRA_URL = "url";
    static final String EXTRA_KEY = "key";
    private static final String CHANNEL = "ubicacion";
    private static final int NOTICE_ID = 71;
    private static final long EVERY_MS = 10_000;
    // In case the server never answers again
    private static final long LIMIT_MS = 4 * 60 * 60 * 1000L;

    private HandlerThread thread;
    private Handler worker;
    private PowerManager.WakeLock wakeLock;
    private LocationManager locations;
    // Only used from the worker thread
    private Location last;
    private long startedAt;
    // Written by the main thread and read by the worker
    private volatile String url;
    private volatile String key;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            boolean goesOn = SystemClock.elapsedRealtime() - startedAt < LIMIT_MS;
            if (goesOn) {
                try {
                    goesOn = send();
                } catch (IOException | JSONException e) {
                    // Without signal: the next one tries again, with a newer point
                }
            }
            if (goesOn) worker.postDelayed(this, EVERY_MS);
            else stopSelf();
        }
    };

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        boolean allowed = isAllowed(this);
        if (intent == null || !allowed) {
            stopSelf();
            return START_NOT_STICKY;
        }
        url = intent.getStringExtra(EXTRA_URL);
        key = intent.getStringExtra(EXTRA_KEY);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0;
        ServiceCompat.startForeground(this, NOTICE_ID, notice(), type);
        // Already running: it goes on with the new key
        if (thread == null) {
            begin();
        } else {
            worker.removeCallbacks(tick);
            worker.post(tick);
        }
        // Android doesn't let it come back alone in the background: the app starts it again when it opens
        return START_NOT_STICKY;
    }

    static boolean isAllowed(Context context) {
        return (
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        );
    }

    private void begin() {
        thread = new HandlerThread("goeats-ubicacion");
        thread.start();
        worker = new Handler(thread.getLooper());
        startedAt = SystemClock.elapsedRealtime();
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "goeats:ubicacion");
        wakeLock.acquire(LIMIT_MS);

        locations = (LocationManager) getSystemService(LOCATION_SERVICE);
        for (String provider : new String[] { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER }) {
            try {
                if (locations.getAllProviders().contains(provider)) locations.requestLocationUpdates(provider, 5000, 0, this, thread.getLooper());
            } catch (SecurityException e) {
                // Only the approximate location was allowed: the other provider answers
            }
        }
        worker.post(tick);
    }

    @Override
    public void onLocationChanged(Location point) {
        // The GPS is finer than the network: this one only counts when the GPS went quiet
        boolean fromNetwork = LocationManager.NETWORK_PROVIDER.equals(point.getProvider());
        if (fromNetwork && last != null && LocationManager.GPS_PROVIDER.equals(last.getProvider()) && ageSeconds(last) < 20) return;
        last = point;
    }

    // Android 10 and older call these, and there they have no body of their own
    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(String provider) {}

    @Override
    public void onProviderDisabled(String provider) {}

    private static double ageSeconds(Location point) {
        return Math.max(0, (SystemClock.elapsedRealtimeNanos() - point.getElapsedRealtimeNanos()) / 1e9);
    }

    // false: the server says there is nothing to share any more
    private boolean send() throws IOException, JSONException {
        JSONObject body = new JSONObject();
        if (last != null) {
            // The age and not the time: the clock of the phone may be wrong. The server drops what is older than 30 s
            body.put("latitude", last.getLatitude()).put("longitude", last.getLongitude()).put("ageSeconds", ageSeconds(last));
        }
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        try {
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setRequestProperty("Authorization", "Bearer " + key);
            connection.setDoOutput(true);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = connection.getResponseCode();
            if (status == 401) return false;
            if (status != 200) return true;
            try (InputStream in = connection.getInputStream()) {
                return new JSONObject(read(in)).optBoolean("active", true);
            }
        } finally {
            connection.disconnect();
        }
    }

    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[1024];
        int size;
        while ((size = in.read(part)) != -1) out.write(part, 0, size);
        return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }

    private Notification notice() {
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Ubicación en vivo", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Se muestra mientras llevas un pedido");
        manager.createNotificationChannel(channel);
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notice)
            .setContentTitle("GoEats está compartiendo tu ubicación")
            .setContentText("Solo mientras llevas un pedido.")
            .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setOngoing(true)
            .build();
    }

    @Override
    public void onDestroy() {
        if (locations != null) locations.removeUpdates(this);
        if (worker != null) worker.removeCallbacksAndMessages(null);
        if (thread != null) thread.quitSafely();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }
}
