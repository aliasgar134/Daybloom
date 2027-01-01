package app.daybloom;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Checks only when someone has enabled both background reminders and Usage Access.
 * No event history or app names are persisted by this service. A notification is
 * intentionally generic so a private app name cannot appear on the lock screen. */
public final class AppLimitJob extends JobService {
    static final int ID=702;
    private static final String CHANNEL="limits";
    private volatile Thread work;

    private static SharedPreferences prefs(Context context){
        return context.getSharedPreferences("limits",Context.MODE_PRIVATE);
    }

    static synchronized void configure(Context context,String raw) throws JSONException{
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(scheduler==null)return;
        SharedPreferences p=prefs(context);
        long now=System.currentTimeMillis();
        JSONArray parsed=new JSONArray(raw);
        if(parsed.length()==0||!ReminderReceiver.permitted(context)||!new ActivityReader(context).allowed()){
            if(p.contains("active")||scheduler.getPendingJob(ID)!=null){
                p.edit().clear().apply();
                scheduler.cancel(ID);
                context.getSystemService(NotificationManager.class).cancel(ID);
            }
            return;
        }
        JSONArray limits=new JSONArray();
        for(int i=0;i<Math.min(200,parsed.length());i++){
            JSONObject item=parsed.optJSONObject(i);
            if(item==null) continue;
            String pkg=item.optString("pkg","");
            int minutes=item.optInt("minutes",-1);
            if(pkg.length()==0||pkg.length()>450||!pkg.matches("[a-zA-Z0-9._]+")||minutes<0||minutes>1440) continue;
            JSONObject kept=new JSONObject().put("pkg",pkg).put("minutes",minutes);
            String rule=item.optString("rule","remind");
            // An essential app is never paused or blocked: it keeps only the reminder rule.
            boolean essential=item.optBoolean("essential",false);
            if(essential) kept.put("essential",true);
            if(!essential&&("block".equals(rule)||"nudge".equals(rule))) kept.put("rule",rule);
            JSONArray days=item.optJSONArray("days");
            if(days!=null&&days.length()>0) kept.put("days",days);
            JSONArray windows=item.optJSONArray("windows");
            if(windows!=null&&windows.length()>0) kept.put("windows",windows);
            int opens=item.optInt("opens",0);
            if(opens>0&&opens<=500) kept.put("opens",opens);
            int hourMinutes=item.optInt("hourMinutes",0);
            if(hourMinutes>=1&&hourMinutes<=60) kept.put("hourMinutes",hourMinutes);
            int cooldown=item.optInt("cooldownMinutes",0);
            if(cooldown>0&&cooldown<=240) kept.put("cooldownMinutes",cooldown);
            long releasedUntil=item.optLong("releasedUntil",0);
            if(releasedUntil>0) kept.put("releasedUntil",Math.min(releasedUntil,now+24*60*60*1000L));
            limits.put(kept);
        }
        if(limits.length()==0){configure(context,"[]");return;}
        p.edit().putString("active",limits.toString()).apply();
        if(scheduler.getPendingJob(ID)!=null)return;
        JobInfo job=new JobInfo.Builder(ID,new ComponentName(context,AppLimitJob.class))
                .setPeriodic(15*60*1000L).build();
        if(scheduler.schedule(job)!=JobScheduler.RESULT_SUCCESS)throw new IllegalStateException("Scheduler unavailable");
    }

    private static final java.time.ZoneId ZONE=java.time.ZoneId.systemDefault();

    /** True when the limit's weekday and time window include this moment. Local time. */
    static boolean scheduled(JSONObject limit,long nowMs){
        java.time.ZonedDateTime at=java.time.Instant.ofEpochMilli(nowMs).atZone(ZONE);
        int weekday=at.getDayOfWeek().getValue()%7;
        JSONArray days=limit.optJSONArray("days");
        if(days!=null&&days.length()>0){
            boolean day=false;
            for(int i=0;i<days.length();i++) if(days.optInt(i,-1)==weekday) day=true;
            if(!day) return false;
        }
        int minute=at.getHour()*60+at.getMinute();
        JSONArray windows=limit.optJSONArray("windows");
        if(windows==null||windows.length()==0) return true;
        for(int i=0;i<windows.length();i++){
            JSONObject w=windows.optJSONObject(i);
            if(w==null) continue;
            int from=w.optInt("from",-1);
            int to=w.optInt("to",-1);
            if(from>=0&&to>from&&minute>=from&&minute<to) return true;
        }
        return false;
    }

    /** Most minutes any one local hour had for this app, or -1 when hours are unknown. */
    static int hourPeakOf(JSONArray apps,String pkg){
        JSONObject row=null;
        for(int j=0;j<apps.length();j++){
            JSONObject a=apps.optJSONObject(j);
            if(a!=null&&pkg.equals(a.optString("pkg"))){row=a;break;}
        }
        JSONArray hourly=row==null?null:row.optJSONArray("hourly");
        if(hourly==null||hourly.length()!=24)return -1;
        int peak=0;
        for(int h=0;h<24;h++)peak=Math.max(peak,hourly.optInt(h,0));
        return peak;
    }

    /** A release the owner granted is honoured until its own timer ends. */
    static boolean released(JSONObject limit,long nowMs){
        return limit.optLong("releasedUntil",0) > nowMs;
    }

    @Override public boolean onStartJob(JobParameters params){
        work=new Thread(()->{
            try{
                String raw=prefs(this).getString("active",null);
                if(raw==null||!ReminderReceiver.permitted(this))return;
                ActivityReader reader=new ActivityReader(this);
                if(!reader.allowed())return;
                LocalDate today=LocalDate.now();
                JSONObject record=reader.summary(1).getJSONObject("usage").optJSONObject(today.toString());
                if(record==null||Thread.currentThread()!=work)return;
                deliver(raw,today.toString(),record.getJSONArray("apps"));
            }catch(Exception unavailable){
                // Some devices do not expose usage events until the user unlocks.
            }finally{
                if(Thread.currentThread()==work){work=null;jobFinished(params,false);}
            }
        },"daybloom-limits");
        work.start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        Thread active=work;
        work=null;
        if(active!=null)active.interrupt();
        return false;
    }
    private void deliver(String raw,String today,JSONArray apps) throws JSONException{
        synchronized(AppLimitJob.class){
            SharedPreferences p=prefs(this);
            if(Thread.currentThread()!=work||!raw.equals(p.getString("active",null))
                ||!LocalDate.now().toString().equals(today)||!ReminderReceiver.permitted(this)
                ||!new ActivityReader(this).allowed())return;
            JSONArray limits=new JSONArray(raw);
            long now=System.currentTimeMillis();
            Set<String> sent=today.equals(p.getString("day",""))?new HashSet<>(p.getStringSet("sent",new HashSet<>())):new HashSet<>();
            int old=sent.size();
            // The strongest rule any newly reached limit asks for, so the text can
            // say what really happened instead of always promising a block.
            String strongest="remind";
            for(int i=0;i<limits.length();i++){
                JSONObject l=limits.getJSONObject(i);
                String name=l.getString("pkg");
                if(sent.contains(name))continue;
                if(!scheduled(l,now)||released(l,now))continue;
                for(int j=0;j<apps.length();j++){
                    JSONObject a=apps.getJSONObject(j);
                    int minutes=a.optInt("minutes",0);
                    int opens=a.optInt("opens",0);
                    int minuteLimit=l.optInt("minutes",0);
                    int opensLimit=l.optInt("opens",0);
                    // Same rule as src/lib/limits.ts: an opens-only limit has no time check.
                    boolean timeLimit=minuteLimit>0||opensLimit<=0;
                    boolean hitMinutes=timeLimit&&minutes>0&&minutes>=minuteLimit;
                    boolean hitOpens=opensLimit>0&&opens>=opensLimit;
                    // Hour peak needs per-app hours; unknown never fires.
                    int hourLimit=l.optInt("hourMinutes",0);
                    boolean hitHour=hourLimit>0&&hourPeakOf(apps,name)>=hourLimit;
                    if(name.equals(a.optString("pkg"))&&(hitMinutes||hitOpens||hitHour)){
                        sent.add(name);
                        String rule=l.optString("rule","remind");
                        if("block".equals(rule))strongest="block";
                        else if("nudge".equals(rule)&&!strongest.equals("block"))strongest="nudge";
                        break;
                    }
                }
            }
            if(sent.size()==old)return;
            NotificationManager nm=getSystemService(NotificationManager.class);
            NotificationChannel channel=new NotificationChannel(CHANNEL,"Daily app limits",NotificationManager.IMPORTANCE_DEFAULT);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            nm.createNotificationChannel(channel);
            Intent open=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("showScreen",true);
            PendingIntent tap=PendingIntent.getActivity(this,ID,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            Notification n=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.notification)
                     .setContentTitle("block".equals(strongest)?"App limit reached":"Time for a break?")
                     .setContentText("block".equals(strongest)
                             ?"An app limit whose schedule is active has been reached. Review your time or release it in Daybloom."
                             :"You reached a daily app limit. Take a minute or review your time.")
                     .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(tap)
                     .setColor(0xff286745).setCategory(Notification.CATEGORY_REMINDER).build();
            nm.notify(ID,n);
            p.edit().putString("day",today).putStringSet("sent",sent).apply();
        }
    }
}
