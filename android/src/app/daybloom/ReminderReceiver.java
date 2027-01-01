package app.daybloom;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

public final class ReminderReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "planned";
    static boolean permitted(Context context) {
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        return nm!=null && nm.areNotificationsEnabled()
            && (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED);
    }
    static void schedule(Context context, JSONObject value) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms==null) return;
        JSONArray tasks=value.optJSONArray("tasks");
        SharedPreferences saved=context.getSharedPreferences("alarms",Context.MODE_PRIVATE);
        int previous=saved.getInt("count",-1);
        int count=tasks==null?0:Math.min(40,tasks.length());
        long timer=value.optLong("timer",0);
        boolean enabled=(count>0||timer>0)&&permitted(context);
        int next=enabled?count:-1;
        if(previous<0&&next<0)return;
        // Keep only a count. The task text lives in the OS alarm, not in preferences.
        saved.edit().putInt("count",Math.max(previous,next)).apply();
        for(int id = 0; id<=Math.max(previous,next); id++){
            Intent intent=new Intent(context,ReminderReceiver.class);
            PendingIntent prior=PendingIntent.getBroadcast(context,id,intent,
                    PendingIntent.FLAG_NO_CREATE|PendingIntent.FLAG_IMMUTABLE);
            if(prior!=null){alarms.cancel(prior);prior.cancel();}
            if (id>next) continue;
            long when;
            if(id==0) when=timer;
            else{
                JSONObject task=tasks==null?null:tasks.optJSONObject(id-1);
                if(task==null)continue;
                when=task.optLong("at",0);
                String title=task.optString("title","");
                if(title.length()>160||title.isEmpty())continue;
                intent.putExtra("title",title);
            }
            if(when<=System.currentTimeMillis())continue;
            intent.putExtra("id",id);
            PendingIntent alarm=PendingIntent.getBroadcast(context,id,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,when,alarm);
        }
        saved.edit().putInt("count",next).apply();
    }
    @Override public void onReceive(Context context,Intent intent){
        if(!permitted(context))return;
        NotificationManager nm=context.getSystemService(NotificationManager.class);
        NotificationChannel channel=new NotificationChannel(CHANNEL,"Tasks and focus sessions",NotificationManager.IMPORTANCE_DEFAULT);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(channel);
        int id=intent.getIntExtra("id",0);
        Intent open=new Intent(context,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if(id!=0)open.putExtra("showTasks",true);
        PendingIntent tap=PendingIntent.getActivity(context,id,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n=new Notification.Builder(context,CHANNEL).setSmallIcon(R.drawable.notification)
            .setContentTitle(id==0?"Focus complete":"Task reminder")
            .setContentText(id==0?"Take a moment for yourself.":intent.getStringExtra("title"))
            .setColor(0xff286745).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(tap).setCategory(Notification.CATEGORY_REMINDER).build();
        nm.notify(id+200,n);
    }
}
