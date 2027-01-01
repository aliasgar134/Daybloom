package app.daybloom;

import android.app.AppOpsManager;
import android.app.KeyguardManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageEvents.Event;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Process;
import android.util.Base64;
import android.util.LruCache;
import java.io.ByteArrayOutputStream;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class ActivityReader {
    private final Context context;
    private final PackageManager packages;
    private volatile Set<String> recentlyUsed = Collections.emptySet();
    private final LruCache<String,String> icons = new LruCache<>(48);

    ActivityReader(Context context) {
        this.context = context;
        packages = context.getPackageManager();
    }
    boolean allowed() {
        AppOpsManager ops = context.getSystemService(AppOpsManager.class);
        return ops != null && ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(), context.getPackageName()) == AppOpsManager.MODE_ALLOWED;
    }
    static ForegroundLedger.Kind kind(int type) {
        switch (type) {
            case Event.ACTIVITY_RESUMED: return ForegroundLedger.Kind.RESUME;
            case Event.ACTIVITY_PAUSED: return ForegroundLedger.Kind.PAUSE;
            case Event.ACTIVITY_STOPPED: return ForegroundLedger.Kind.STOP;
            case Event.SCREEN_INTERACTIVE: return ForegroundLedger.Kind.ON;
            case Event.SCREEN_NON_INTERACTIVE: return ForegroundLedger.Kind.OFF;
            case Event.KEYGUARD_SHOWN: return ForegroundLedger.Kind.LOCK;
            case Event.KEYGUARD_HIDDEN: return ForegroundLedger.Kind.UNLOCK;
            case Event.DEVICE_SHUTDOWN: return ForegroundLedger.Kind.SHUTDOWN;
            case Event.DEVICE_STARTUP: return ForegroundLedger.Kind.STARTUP;
            default: return null;
        }
    }
    JSONObject summary() throws JSONException {
        return summary(7);
    }
    JSONObject summary(int days) throws JSONException {
        if (!allowed()) throw new SecurityException();
        final ZoneId zone=ZoneId.systemDefault();
        LocalDate today=LocalDate.now(zone);
        long start=today.minusDays(days-1).atStartOfDay(zone).toInstant().toEpochMilli();
        long end=System.currentTimeMillis();
        UsageStatsManager usm=context.getSystemService(UsageStatsManager.class);
        if (usm == null) throw new IllegalStateException();
        // A prior evening event can still be active after local midnight.
        UsageEvents events=usm.queryEvents(start-86400000L,end);
        if (events == null) throw new IllegalStateException();
        KeyguardManager guard=context.getSystemService(KeyguardManager.class);
        ForegroundLedger ledger=new ForegroundLedger(zone,start,guard==null||guard.isDeviceSecure());
        Event e=new Event();
        while(events.hasNextEvent()){
            if (!events.getNextEvent(e)) break;
            ForegroundLedger.Kind k=kind(e.getEventType());
            if(k!=null && e.getTimeStamp()<=end)
                ledger.event(e.getTimeStamp(), k, e.getPackageName(), e.getClassName());
        }
        ledger.finish(end);
        if (!allowed()) throw new SecurityException();
        JSONObject result=new JSONObject();
        Set<String> names=new HashSet<>();
        for (Map.Entry<LocalDate,ForegroundLedger.Day> row : ledger.days.entrySet()) {
            ForegroundLedger.Day day=row.getValue();
            JSONArray bars=new JSONArray();
            for(int value:day.round(day.hours)) bars.put(value);
            Set<String> pkgs=new HashSet<>(day.apps.keySet());
            pkgs.addAll(day.opens.keySet());
            List<String> list=new ArrayList<>(pkgs);
            list.sort((a,b)->{
                long x=day.apps.getOrDefault(b,0L), y=day.apps.getOrDefault(a,0L);
                return x!=y ? Long.compare(x,y) : a.compareTo(b);
            });
            JSONArray apps=new JSONArray();
            int kept=0;
            for(String pkg:list){
                if(kept>=40)break; // bounded: the 40 largest apps per day carry hourly data
                long ms=day.apps.getOrDefault(pkg,0L);
                int opens=day.opens.getOrDefault(pkg,0);
                int minutes=ForegroundLedger.Day.appMinutes(ms);
                if(minutes==0&&opens==0)continue;
                kept++;
                names.add(pkg);
                JSONArray hourly=new JSONArray();
                long[] perHour=day.appHours.getOrDefault(pkg,new long[24]);
                for(int h=0;h<24;h++) hourly.put(ForegroundLedger.Day.appMinutes(perHour[h]));
                apps.put(new JSONObject().put("pkg",pkg).put("name",label(pkg)).put("minutes",minutes).put("opens",opens).put("hourly",hourly));
            }
            JSONObject daily=new JSONObject()
                    .put("source","device").put("apps",apps).put("minutes",day.minutes())
                    .put("hourly",bars).put("updatedAt",end).put("partial",day.partial);
            if(ledger.reportsUnlocks())daily.put("pickups",day.unlocks);
            result.put(row.getKey().toString(),daily);
        }
        recentlyUsed=names;
        return new JSONObject().put("usage",result);
    }
    private String label(String pkg) {
        try{
            String label=packages.getApplicationLabel(packages.getApplicationInfo(pkg,0)).toString().trim();
            if(!label.isEmpty())return label.substring(0,Math.min(120,label.length()));
        } catch(PackageManager.NameNotFoundException|RuntimeException ignored){ }
        return pkg.substring(0,Math.min(pkg.length(),180));
    }
    String icon(String pkg) {
        if (pkg==null||!recentlyUsed.contains(pkg))return "";
        String hit=icons.get(pkg);
        if(hit!=null)return hit;
        try{
            Drawable source=packages.getApplicationIcon(pkg);
            Bitmap bitmap=Bitmap.createBitmap(84,84,Bitmap.Config.ARGB_8888);
            source.setBounds(0,0,84,84);
            source.draw(new Canvas(bitmap));
            ByteArrayOutputStream stream=new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG,100,stream);
            bitmap.recycle();
            String value="data:image/png;base64,"+Base64.encodeToString(stream.toByteArray(),Base64.NO_WRAP);
            icons.put(pkg,value);
            return value;
        }catch(PackageManager.NameNotFoundException|RuntimeException ignored){return "";}
    }
}
