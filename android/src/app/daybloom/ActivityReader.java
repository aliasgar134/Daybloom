package app.daybloom;

import android.app.AppOpsManager;
import android.app.ActivityManager;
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
import java.util.HashMap;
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
    private final LruCache<String,String> icons;
    private final int iconSize;

    ActivityReader(Context context) {
        this.context = context;
        packages = context.getPackageManager();
        ActivityManager manager=context.getSystemService(ActivityManager.class);
        boolean small=manager==null || manager.isLowRamDevice() || manager.getMemoryClass()<=128;
        iconSize=small ? 48 : 72;
        // Limit encoded cache storage, including unusually detailed icons.
        icons=new LruCache<String,String>(small ? 96*1024 : 384*1024){
            @Override protected int sizeOf(String key,String value){return 2*(key.length()+value.length());}
        };
    }
    boolean allowed() {
        try{
            AppOpsManager ops = context.getSystemService(AppOpsManager.class);
            if(ops != null && ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(), context.getPackageName()) == AppOpsManager.MODE_ALLOWED)return true;
        }catch(RuntimeException unavailable){ /* Denied or profile locked. */ }
        trim(true);
        return false;
    }
    void trim(boolean forget){
        icons.evictAll();
        if(forget)recentlyUsed=Collections.emptySet();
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
        return summary(7,null);
    }
    // The foreground view shows the 40 most-used packages. A user-selected
    // limit may concern a different app. Return only configured rows to the
    // job, with neither labels nor icons nor a second copy of the event stream.
    JSONObject watchedSummary(Set<String> packages) throws JSONException {
        if(packages.isEmpty() || packages.size()>200)throw new IllegalArgumentException();
        return summary(1,packages).getJSONObject("usage");
    }
    private JSONObject summary(int days,Set<String> watched) throws JSONException {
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
        int count = 0;
        while(events.hasNextEvent()){
            if ((count & 1023)==0 && (Thread.currentThread().isInterrupted() || !allowed()))throw new SecurityException();
            if (++count > 300000 || !events.getNextEvent(e)) throw new IllegalStateException("Incomplete activity window");
            ForegroundLedger.Kind k=kind(e.getEventType());
            if(k!=null && e.getTimeStamp()<end)
                ledger.event(e.getTimeStamp(), k, e.getPackageName(), e.getClassName());
        }
        ledger.finish(end);
        if (!allowed()) throw new SecurityException();
        JSONObject result=new JSONObject();
        Set<String> names=new HashSet<>();
        Map<String,String> labels=new HashMap<>();
        for (Map.Entry<LocalDate,ForegroundLedger.Day> row : ledger.days.entrySet()) {
            ForegroundLedger.Day day=row.getValue();
            // A cursor, a lock or missing history alone cannot establish zero phone time.
            if (day.apps.isEmpty() && day.opens.isEmpty() && day.unlocks == 0) continue;
            if (day.apps.isEmpty() && day.opens.isEmpty()) day.partial = true;
            JSONArray bars=new JSONArray();
            for(int value:day.round(day.hours)) bars.put(value);
            Set<String> pkgs=new HashSet<>(day.apps.keySet());
            pkgs.addAll(day.opens.keySet());
            if(watched!=null)pkgs.retainAll(watched);
            List<String> list=new ArrayList<>(pkgs);
            list.sort((a,b)->{
                long x=day.apps.getOrDefault(b,0L), y=day.apps.getOrDefault(a,0L);
                return x!=y ? Long.compare(x,y) : a.compareTo(b);
            });
            JSONArray apps=new JSONArray();
            int kept=0;
            for(String pkg:list){
                if(watched==null && kept>=40)break; // bounded: the 40 largest apps per day carry hourly data
                long ms=day.apps.getOrDefault(pkg,0L);
                int opens=day.opens.getOrDefault(pkg,0);
                int minutes=ForegroundLedger.Day.appMinutes(ms);
                if(minutes==0&&opens==0)continue;
                kept++;
                names.add(pkg);
                JSONObject app = new JSONObject().put("pkg",pkg).put("minutes",minutes).put("opens",opens);
                if(watched==null)app.put("name",labels.computeIfAbsent(pkg,this::label));
                int[] perHour = day.appBars(pkg);
                if (perHour!=null) {
                    JSONArray hourly=new JSONArray();
                    for(int value:perHour) hourly.put(value);
                    app.put("hourly",hourly);
                }
                apps.put(app);
            }
            JSONObject daily=new JSONObject()
                    .put("source","device").put("apps",apps).put("minutes",day.minutes())
                    .put("hourly",bars).put("updatedAt",end).put("partial",day.partial);
            if(day.sawKeyguard)daily.put("pickups",day.unlocks);
            result.put(row.getKey().toString(),daily);
        }
        if (!allowed()) throw new SecurityException();
        if (!zone.equals(ZoneId.systemDefault()) || System.currentTimeMillis()<end) throw new IllegalStateException();
        if(watched==null)recentlyUsed=names;
        JSONObject reply = new JSONObject().put("usage",result);
        if (days > 1) reply.put("screen",new JSONObject()
                .put("zone",zone.getId()).put("from",start).put("until",end)
                .put("events",new JSONArray(ledger.signals)).put("truncated",ledger.truncated));
        return reply;
    }
    private String label(String pkg) {
        try{
            String label=packages.getApplicationLabel(packages.getApplicationInfo(pkg,0)).toString().trim();
            if(!label.isEmpty())return label.substring(0,Math.min(120,label.length()));
        } catch(PackageManager.NameNotFoundException|RuntimeException ignored){ }
        return pkg.substring(0,Math.min(pkg.length(),180));
    }
    String icon(String pkg) {
        if (pkg==null||pkg.length()>450||!recentlyUsed.contains(pkg)||!allowed())return "";
        String hit=icons.get(pkg);
        if(hit!=null)return hit;
        try{
            Drawable source=packages.getApplicationIcon(pkg);
            Bitmap bitmap=Bitmap.createBitmap(iconSize,iconSize,Bitmap.Config.ARGB_8888);
            ByteArrayOutputStream stream=new ByteArrayOutputStream();
            try{
                source.setBounds(0,0,iconSize,iconSize);
                source.draw(new Canvas(bitmap));
                if(!bitmap.compress(Bitmap.CompressFormat.PNG,100,stream))return "";
            }finally{bitmap.recycle();}
            if(!allowed() || !recentlyUsed.contains(pkg))return "";
            String value="data:image/png;base64,"+Base64.encodeToString(stream.toByteArray(),Base64.NO_WRAP);
            icons.put(pkg,value);
            return value;
        }catch(PackageManager.NameNotFoundException|RuntimeException ignored){return "";}
    }
}
