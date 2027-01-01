package app.daybloom;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.HealthPermissions;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.AggregationType;
import android.health.connect.datatypes.HydrationRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.os.OutcomeReceiver;
import android.widget.Toast;
import java.time.Instant;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.function.Consumer;
import java.util.function.ToIntFunction;
import org.json.JSONObject;

/** Only loaded on Android 14+. User-initiated, foreground aggregates for one check-in. */
final class HealthReader {
    private final HealthConnectManager manager;
    private final Executor main;
    private final Map<String,Object> result=new HashMap<>();
    private final Consumer<String> deliver;
    private int pending=1;
    private boolean failed;

    private HealthReader(Context context,String date,Consumer<String> callback){
        manager=context.getSystemService(HealthConnectManager.class);
        main=context.getMainExecutor();
        deliver=callback;
        result.put("date",date);
    }
    static boolean available(Context context){
        try{return context.getSystemService(HealthConnectManager.class)!=null;}
        catch(RuntimeException|LinkageError unavailable){return false;}
    }
    static String[] permissions(){
        return new String[]{HealthPermissions.READ_STEPS,HealthPermissions.READ_SLEEP,HealthPermissions.READ_HYDRATION};
    }
    private static boolean allowed(Context context,String permission){
        return context.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;
    }
    static boolean hasAccess(Context context){
        for(String permission:permissions())if(allowed(context,permission))return true;
        return false;
    }
    static void manage(Activity activity){
        try{
            activity.startActivity(new Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS)
                .putExtra(Intent.EXTRA_PACKAGE_NAME,activity.getPackageName()));
        }catch(RuntimeException unavailable){
            Toast.makeText(activity,"Manage Daybloom in Health Connect app permissions.",Toast.LENGTH_LONG).show();
        }
    }
    static void read(Context context,String date,Consumer<String> deliver){
        if(!hasAccess(context)){
            deliver.accept("{\"error\":\"permission\"}");
            return;
        }
        try{
            HealthWindow range=new HealthWindow(date,Instant.now(),ZoneId.systemDefault());
            HealthReader h=new HealthReader(context,date,deliver);
            if(allowed(context,HealthPermissions.READ_STEPS)){
                h.total("steps",range.dayStart,range.dayEnd,StepsRecord.STEPS_COUNT_TOTAL,HealthWindow::steps);
            }
            if(allowed(context,HealthPermissions.READ_SLEEP)){
                h.total("sleep",range.sleepStart,range.sleepEnd,SleepSessionRecord.SLEEP_DURATION_TOTAL,HealthWindow::minutes);
            }
            if(allowed(context,HealthPermissions.READ_HYDRATION)){
                h.total("water",range.dayStart,range.dayEnd,HydrationRecord.VOLUME_TOTAL,
                    volume->HealthWindow.milliliters(volume.getInLiters()));
            }
            h.finish();
        }catch(RuntimeException|LinkageError error){deliver.accept("{\"error\":\"unavailable\"}");}
    }

    // Callbacks and counters are confined to the Android main thread.
    private <T> void total(String key,Instant from,Instant until,AggregationType<T> type,ToIntFunction<T> convert){
        if(!until.isAfter(from))return;
        pending++;
        try{
            TimeInstantRangeFilter filter=new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(until).build();
            AggregateRecordsRequest<T> request=new AggregateRecordsRequest.Builder<T>(filter).addAggregationType(type).build();
            manager.aggregate(request,main,new OutcomeReceiver<AggregateRecordsResponse<T>,HealthConnectException>(){
                @Override public void onResult(AggregateRecordsResponse<T> response){
                    try{
                        T value=response.get(type);
                        if(value!=null)result.put(key,convert.applyAsInt(value));
                    }catch(RuntimeException invalid){failed=true;}
                    finish();
                }
                @Override public void onError(HealthConnectException error){failed=true;finish();}
            });
        }catch(RuntimeException e){failed=true;finish();}
    }
    private void finish(){
        if(--pending!=0)return;
        if(failed)result.put("error","unavailable");
        deliver.accept(new JSONObject(result).toString());
    }
}
