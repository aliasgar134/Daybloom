package app.daybloom;

import android.Manifest;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import java.time.LocalDate;
import java.util.Iterator;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;

/** Run on an isolated emulator. No task names, readings or package labels are printed. */
public final class DeviceChecks extends Instrumentation {
    private final Bundle results=new Bundle();
    private boolean verifyTestTotals;
    private boolean expectRecordedUsage;
    @Override public void onCreate(Bundle arguments){
        super.onCreate(arguments);
        verifyTestTotals=arguments!=null&&"true".equals(arguments.getString("fixture"));
        expectRecordedUsage=arguments!=null&&"true".equals(arguments.getString("expectUsage"));
        start();
    }
    @Override public void onStart(){
        Context context=getTargetContext();
        try{
            require(context.checkSelfPermission(Manifest.permission.INTERNET)==PackageManager.PERMISSION_DENIED,
                "Unexpected internet access");
            results.putString("network","no internet permission");
            verifyUsage(context);
            verifyLocalWindow();
            verifyLimits(context);
            if(Build.VERSION.SDK_INT>=34&&HealthReader.available(context)){
                verifyHealth(context);
            }else results.putString("health","unsupported");
            results.putString("notificationAccess",Boolean.toString(ReminderReceiver.permitted(context)));
            results.putString("status","passed");
            finish(Activity.RESULT_OK,results);
        }catch(Throwable t){
            results.putString("failure",t.getClass().getName()+": "+t.getMessage());
            finish(Activity.RESULT_CANCELED,results);
        }
    }
    private static void require(boolean ok,String message){
        if(!ok)throw new AssertionError(message);
    }
    private void verifyUsage(Context context)throws Exception{
        ActivityReader reader=new ActivityReader(context);
        if(!reader.allowed()){
            require(!expectRecordedUsage,"Usage Access is needed for this test.");
            try{reader.summary();throw new AssertionError("Usage permission was not checked");}
            catch(SecurityException expected){results.putString("usage","denied, read blocked");}
            return;
        }
        JSONObject days=reader.summary().getJSONObject("usage");
        int count=0,total=0;
        for(Iterator<String> it=days.keys();it.hasNext();){
            String day=it.next();
            require(!LocalDate.parse(day).isAfter(LocalDate.now()),"Future entry");
            JSONObject u=days.getJSONObject(day);
            JSONArray apps=u.getJSONArray("apps"),bars=u.getJSONArray("hourly");
            int b=0;
            require(bars.length()==24,"Expected 24 hourly bins");
            for(int i=0;i<apps.length();i++){
                JSONObject app=apps.getJSONObject(i);
                if(app.has("hourly")){
                    JSONArray hours=app.getJSONArray("hourly");
                    require(hours.length()==24,"Expected 24 app hours");
                    int minutes=0;
                    for(int h=0;h<24;h++)minutes+=hours.getInt(h);
                    require(minutes==app.getInt("minutes"),"App hours disagree with app total");
                }
                if(count==0&&i==0){
                    String icon=reader.icon(app.getString("pkg"));
                    require(icon.isEmpty()||icon.startsWith("data:image/png;base64,"),"Invalid icon type");
                }
            }
            for(int i=0;i<bars.length();i++)b+=bars.getInt(i);
            // Split-screen apps overlap and the list is capped. Only wall-clock
            // bins must equal the reported device minutes.
            require(b==u.getInt("minutes"),"Device hours disagree with device total");
            require(apps.length()<=40,"Too many foreground rows");
            total+=b;
            count++;
        }
        require(!expectRecordedUsage || total>0,"Expected foreground minutes but none were recorded.");
        require(reader.icon("unlisted.package").isEmpty(),"Unexpected icon access");
        results.putString("usage",count==0?"no events available":"consistent device events");
    }
    private void verifyLocalWindow()throws Exception{
        java.util.TimeZone before=java.util.TimeZone.getDefault();
        long instant=java.time.Instant.parse("2027-01-04T09:00:00Z").toEpochMilli();
        JSONObject limit=new JSONObject().put("windows",new JSONArray()
                .put(new JSONObject().put("from",540).put("to",600)));
        try{
            // Only this instrumentation process. Does not change the device clock.
            java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"));
            require(AppLimitJob.scheduled(limit,instant),"Missing local window");
            java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("Asia/Kolkata"));
            require(!AppLimitJob.scheduled(limit,instant),"Stale timezone used by limit job");
            require(AppLimitJob.scheduled(limit,instant-330*60000L),"Half-hour offset lost");
            results.putString("localWindow","UTC and Kolkata in same process");
        }finally{java.util.TimeZone.setDefault(before);}
    }
    private void verifyLimits(Context context)throws Exception{
        android.app.job.JobScheduler scheduler=context.getSystemService(android.app.job.JobScheduler.class);
        require(scheduler!=null,"Job scheduling unavailable");
        if(scheduler.getPendingJob(AppLimitJob.ID)!=null){
            results.putString("limits","earlier configuration left in place");
            return;
        }
        boolean enabled=new ActivityReader(context).allowed()&&ReminderReceiver.permitted(context);
        String config=new JSONArray().put(new JSONObject().put("pkg",context.getPackageName()).put("minutes",1)).toString();
        try{
            AppLimitJob.configure(context,new JSONArray().put(new JSONObject()
                    .put("pkg",context.getPackageName()).put("minutes",0)).toString());
            require(scheduler.getPendingJob(AppLimitJob.ID)==null,"Ambiguous zero became a day-away reminder");
            AppLimitJob.configure(context,config);
            require((scheduler.getPendingJob(AppLimitJob.ID)!=null)==enabled,"Incorrect reminder state");
        }finally{
            AppLimitJob.configure(context,"[]");
        }
        require(scheduler.getPendingJob(AppLimitJob.ID)==null,"Reminder not cancelled");
        results.putString("limits",enabled?"scheduled and cancelled":"blocked without permission");
    }
    private void verifyHealth(Context context)throws Exception{
        boolean granted=HealthReader.hasAccess(context);
        Intent show=new Intent(context,PrivacyActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Activity activity=startActivitySync(show);
        waitForIdleSync();
        try{
            AtomicReference<String> response=new AtomicReference<>();
            CountDownLatch received=new CountDownLatch(1);
            runOnMainSync(()->HealthReader.read(context,LocalDate.now().toString(),value->{
                response.set(value);
                received.countDown();
            }));
            require(received.await(60,TimeUnit.SECONDS),"Health Connect timed out");
            JSONObject result=new JSONObject(response.get());
            if(granted){
                require(!result.has("error"),"Could not read Health Connect totals");
                require(result.has("date"),"No selected day");
                if(verifyTestTotals){
                    require(result.optInt("sleep")==457,"Incorrect sleep duration");
                    require(result.optInt("steps")==7923,"Incorrect step total");
                    require(result.optInt("water")==1350,"Incorrect hydration amount");
                }
                results.putString("health",verifyTestTotals?"three fixture totals matched":"foreground read completed");
            }else{
                require(!verifyTestTotals,"Test readings require health access");
                require(result.optString("error").equals("permission"),"Health permission was not checked");
                results.putString("health","denied, read blocked");
            }
        }finally{runOnMainSync(activity::finish);}
    }
}
