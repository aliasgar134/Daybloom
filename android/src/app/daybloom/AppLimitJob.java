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
            JSONObject item=parsed.getJSONObject(i);
            String pkg=item.getString("pkg");
            int minutes=item.getInt("minutes");
            if(pkg.length()<=450&&pkg.matches("[a-zA-Z0-9._]+")&&minutes>=0&&minutes<=1440)
                limits.put(new JSONObject().put("pkg",pkg).put("minutes",minutes));
        }
        if(limits.length()==0){configure(context,"[]");return;}
        p.edit().putString("active",limits.toString()).apply();
        if(scheduler.getPendingJob(ID)!=null)return;
        JobInfo job=new JobInfo.Builder(ID,new ComponentName(context,AppLimitJob.class))
                .setPeriodic(15*60*1000L).build();
        if(scheduler.schedule(job)!=JobScheduler.RESULT_SUCCESS)throw new IllegalStateException("Scheduler unavailable");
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
            Set<String> sent=today.equals(p.getString("day",""))?new HashSet<>(p.getStringSet("sent",new HashSet<>())):new HashSet<>();
            int old=sent.size();
            for(int i=0;i<limits.length();i++){
                JSONObject l=limits.getJSONObject(i);
                String name=l.getString("pkg");
                if(sent.contains(name))continue;
                for(int j=0;j<apps.length();j++){
                    JSONObject a=apps.getJSONObject(j);
                    int minutes=a.optInt("minutes",0);
                    if(name.equals(a.optString("pkg"))&&minutes>0&&minutes>=l.getInt("minutes")){
                        sent.add(name);break;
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
                     .setContentTitle("Time for a break?")
                     .setContentText("You reached a daily app limit. Take a minute or review your time.")
                     .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(tap)
                     .setColor(0xff286745).setCategory(Notification.CATEGORY_REMINDER).build();
            nm.notify(ID,n);
            p.edit().putString("day",today).putStringSet("sent",sent).apply();
        }
    }
}
