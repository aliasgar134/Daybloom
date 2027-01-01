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
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.ActiveCaloriesBurnedRecord;
import android.health.connect.datatypes.AggregationType;
import android.health.connect.datatypes.DistanceRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.HeartRateVariabilityRmssdRecord;
import android.health.connect.datatypes.HydrationRecord;
import android.health.connect.datatypes.OxygenSaturationRecord;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.TotalCaloriesBurnedRecord;
import android.os.OutcomeReceiver;
import android.widget.Toast;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.function.Consumer;
import java.util.function.ToIntFunction;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reads user-authorised Health Connect data for one day. The list of data types
 * is fixed here and every one of them is opt-in through Android's own
 * permission screen; a type the user did not allow is simply not requested.
 * Data from HONOR Health, Mi Fitness or any other app appears here because
 * those apps chose to write it to Health Connect — Daybloom never pairs with
 * a watch over Bluetooth and never modifies device data.
 */
final class HealthReader {
    private final HealthConnectManager manager;
    private final Executor main;
    private final Map<String,Object> result=new HashMap<>();
    private final Consumer<String> deliver;
    private int pending=1;
    private boolean failed;

    /** One extra metric we may read, with its permission and unit. */
    private enum Metric {
        STEPS(HealthPermissions.READ_STEPS),
        SLEEP(HealthPermissions.READ_SLEEP),
        HYDRATION(HealthPermissions.READ_HYDRATION),
        HEART_RATE(HealthPermissions.READ_HEART_RATE),
        RESTING_HEART_RATE(HealthPermissions.READ_RESTING_HEART_RATE),
        HRV(HealthPermissions.READ_HEART_RATE_VARIABILITY),
        OXYGEN(HealthPermissions.READ_OXYGEN_SATURATION),
        ACTIVE_CALORIES(HealthPermissions.READ_ACTIVE_CALORIES_BURNED),
        TOTAL_CALORIES(HealthPermissions.READ_TOTAL_CALORIES_BURNED),
        DISTANCE(HealthPermissions.READ_DISTANCE),
        EXERCISE(HealthPermissions.READ_EXERCISE);
        final String permission;
        Metric(String permission){this.permission=permission;}
    }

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
        List<String> list=new ArrayList<>();
        for(Metric metric:Metric.values())list.add(metric.permission);
        return list.toArray(new String[0]);
    }
    private static boolean allowed(Context context,String permission){
        return context.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;
    }
    static boolean hasAccess(Context context){
        for(String permission:permissions())if(allowed(context,permission))return true;
        return false;
    }
    /** The permissions the user has actually granted, for the Devices screen. */
    static String[] granted(Context context){
        List<String> list=new ArrayList<>();
        for(Metric metric:Metric.values())if(allowed(context,metric.permission))list.add(metric.name());
        return list.toArray(new String[0]);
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
            if(allowed(context,Metric.STEPS.permission)){
                h.total("steps",range.dayStart,range.dayEnd,StepsRecord.STEPS_COUNT_TOTAL,HealthWindow::steps);
            }
            if(allowed(context,Metric.SLEEP.permission)){
                h.total("sleep",range.sleepStart,range.sleepEnd,SleepSessionRecord.SLEEP_DURATION_TOTAL,HealthWindow::minutes);
                h.sleepStages(context,range,range.zone);
            }
            if(allowed(context,Metric.HYDRATION.permission)){
                h.total("water",range.dayStart,range.dayEnd,HydrationRecord.VOLUME_TOTAL,
                    volume->HealthWindow.milliliters(volume.getInLiters()));
            }
            if(allowed(context,Metric.ACTIVE_CALORIES.permission)){
                h.total("activeCalories",range.dayStart,range.dayEnd,ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL,
                    energy->HealthWindow.kilocalories(energy.getInCalories()));
            }
            if(allowed(context,Metric.TOTAL_CALORIES.permission)){
                h.total("totalCalories",range.dayStart,range.dayEnd,TotalCaloriesBurnedRecord.ENERGY_TOTAL,
                    energy->HealthWindow.kilocalories(energy.getInCalories()));
            }
            if(allowed(context,Metric.DISTANCE.permission)){
                h.total("distance",range.dayStart,range.dayEnd,DistanceRecord.DISTANCE_TOTAL,
                    distance->HealthWindow.meters(distance.getInMeters()));
            }
            if(allowed(context,Metric.EXERCISE.permission)){
                h.exerciseMinutes(context,range);
            }
            if(allowed(context,Metric.HEART_RATE.permission)){
                h.heartRate(context,range);
            }
            if(allowed(context,Metric.RESTING_HEART_RATE.permission)){
                h.averageSample(context,range,"restingHeartRate",RestingHeartRateRecord.class,
                    record->(int)Math.round(record.getBeatsPerMinute()));
            }
            if(allowed(context,Metric.HRV.permission)){
                h.averageSample(context,range,"hrv",HeartRateVariabilityRmssdRecord.class,
                    record->(int)Math.round(record.getHeartRateVariabilityMillis()));
            }
            if(allowed(context,Metric.OXYGEN.permission)){
                h.averageSample(context,range,"oxygen",OxygenSaturationRecord.class,
                    record->(int)Math.round(record.getPercentage().getValue()));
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

    private interface Sample<T>{int value(T record);}

    /** Latest recorded heart rate in the window, kept as a real measurement. */
    private void heartRate(Context context,HealthWindow range){
        pending++;
        try{
            ReadRecordsRequestUsingFilters<HeartRateRecord> request=
                new ReadRecordsRequestUsingFilters.Builder<>(HeartRateRecord.class)
                    .setTimeRangeFilter(new TimeInstantRangeFilter.Builder()
                        .setStartTime(range.dayStart).setEndTime(range.dayEnd).build())
                    .build();
            manager.readRecords(request,main,new OutcomeReceiver<ReadRecordsResponse<HeartRateRecord>,HealthConnectException>(){
                @Override public void onResult(ReadRecordsResponse<HeartRateRecord> response){ List<HeartRateRecord> records=response.getRecords();
                    try{
                        Integer latest=null;
                        int min=Integer.MAX_VALUE,max=0,count=0;
                        long sum=0;
                        for(HeartRateRecord record:records){
                            for(HeartRateRecord.HeartRateSample sample:record.getSamples()){
                                int bpm=(int)Math.round(sample.getBeatsPerMinute());
                                if(bpm<25||bpm>260)continue;
                                if(latest==null||sample.getTime().isAfter(lastSample)){latest=bpm;lastSample=sample.getTime();}
                                min=Math.min(min,bpm);max=Math.max(max,bpm);sum+=bpm;count++;
                            }
                        }
                        if(count>0){
                            result.put("heartRate",latest);
                            result.put("heartRateMin",min);
                            result.put("heartRateMax",max);
                            result.put("heartRateAvg",(int)Math.round((double)sum/count));
                            result.put("heartRateSamples",count);
                        }
                    }catch(RuntimeException invalid){failed=true;}
                    finish();
                }
                @Override public void onError(HealthConnectException error){failed=true;finish();}
            });
        }catch(RuntimeException e){failed=true;finish();}
    }
    private Instant lastSample=Instant.EPOCH;

    private <T extends android.health.connect.datatypes.Record> void averageSample(Context context,HealthWindow range,String key,Class<T> type,Sample<T> extract){
        pending++;
        try{
            ReadRecordsRequestUsingFilters<T> request=
                new ReadRecordsRequestUsingFilters.Builder<>(type)
                    .setTimeRangeFilter(new TimeInstantRangeFilter.Builder()
                        .setStartTime(range.dayStart).setEndTime(range.dayEnd).build())
                    .build();
            manager.readRecords(request,main,new OutcomeReceiver<ReadRecordsResponse<T>,HealthConnectException>(){
                @Override public void onResult(ReadRecordsResponse<T> response){ List<T> records=response.getRecords();
                    try{
                        long sum=0;int count=0;
                        for(T record:records){int value=extract.value(record);if(value>0){sum+=value;count++;}}
                        if(count>0)result.put(key,(int)Math.round((double)sum/count));
                    }catch(RuntimeException invalid){failed=true;}
                    finish();
                }
                @Override public void onError(HealthConnectException error){failed=true;finish();}
            });
        }catch(RuntimeException e){failed=true;finish();}
    }

    private void exerciseMinutes(Context context,HealthWindow range){
        pending++;
        try{
            ReadRecordsRequestUsingFilters<ExerciseSessionRecord> request=
                new ReadRecordsRequestUsingFilters.Builder<>(ExerciseSessionRecord.class)
                    .setTimeRangeFilter(new TimeInstantRangeFilter.Builder()
                        .setStartTime(range.dayStart).setEndTime(range.dayEnd).build())
                    .build();
            manager.readRecords(request,main,new OutcomeReceiver<ReadRecordsResponse<ExerciseSessionRecord>,HealthConnectException>(){
                @Override public void onResult(ReadRecordsResponse<ExerciseSessionRecord> response){ List<ExerciseSessionRecord> records=response.getRecords();
                    try{
                        long millis=0;
                        JSONArray sessions=new JSONArray();
                        for(ExerciseSessionRecord record:records){
                            Duration duration=Duration.between(record.getStartTime(),record.getEndTime());
                            long minutes=Math.max(0,Math.min(1440,duration.toMinutes()));
                            millis+=minutes*60000;
                            JSONObject item=new JSONObject();
                            item.put("minutes",minutes);
                            item.put("title",record.getTitle()==null?"Workout":record.getTitle());
                            item.put("start",record.getStartTime().toString());
                            item.put("end",record.getEndTime().toString());
                            if(sessions.length()<10)sessions.put(item);
                        }
                        if(millis>0){
                            result.put("exerciseMinutes",(int)(millis/60000));
                            result.put("workouts",sessions);
                        }
                    }catch(RuntimeException|JSONException invalid){failed=true;}
                    finish();
                }
                @Override public void onError(HealthConnectException error){failed=true;finish();}
            });
        }catch(RuntimeException e){failed=true;finish();}
    }

    /** Stage durations are the watch's own estimates, summed per stage. */
    private void sleepStages(Context context,HealthWindow range,ZoneId zone){
        pending++;
        try{
            ReadRecordsRequestUsingFilters<SleepSessionRecord> request=
                new ReadRecordsRequestUsingFilters.Builder<>(SleepSessionRecord.class)
                    .setTimeRangeFilter(new TimeInstantRangeFilter.Builder()
                        .setStartTime(range.sleepStart).setEndTime(range.sleepEnd).build())
                    .build();
            manager.readRecords(request,main,new OutcomeReceiver<ReadRecordsResponse<SleepSessionRecord>,HealthConnectException>(){
                @Override public void onResult(ReadRecordsResponse<SleepSessionRecord> response){ List<SleepSessionRecord> records=response.getRecords();
                    try{
                        long deep=0,light=0,rem=0,awake=0;
                        boolean any=false;
                        Instant earliest=null,latest=null;
                        for(SleepSessionRecord record:records){
                            if(earliest==null||record.getStartTime().isBefore(earliest))earliest=record.getStartTime();
                            if(latest==null||record.getEndTime().isAfter(latest))latest=record.getEndTime();
                            for(SleepSessionRecord.Stage stage:record.getStages()){
                                long minutes=Math.max(0,Duration.between(stage.getStartTime(),stage.getEndTime()).toMinutes());
                                if(minutes==0)continue;
                                any=true;
                                switch(stage.getType()){
                                    case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_DEEP: deep+=minutes; break;
                                    case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_REM: rem+=minutes; break;
                                    case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE:
                                    case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_IN_BED:
                                    case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_OUT_OF_BED: awake+=minutes; break;
                                    case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_LIGHT:
                                    case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING:
                                    default: light+=minutes; break;
                                }
                            }
                        }
                        if(earliest!=null&&latest!=null&&zone!=null){
                            result.put("sleepStart",earliest.atZone(zone).toLocalDateTime().toString());
                            result.put("sleepEnd",latest.atZone(zone).toLocalDateTime().toString());
                        }
                        if(any){
                            JSONObject stages=new JSONObject();
                            stages.put("deep",Math.min(1440,deep));
                            stages.put("light",Math.min(1440,light));
                            stages.put("rem",Math.min(1440,rem));
                            stages.put("awake",Math.min(1440,awake));
                            result.put("sleepStages",stages);
                        }
                    }catch(RuntimeException|JSONException invalid){failed=true;}
                    finish();
                }
                @Override public void onError(HealthConnectException error){failed=true;finish();}
            });
        }catch(RuntimeException e){failed=true;finish();}
    }


    /**
     * Whether the platform Health Connect service is present on this device.
     * Only two documented APIs are used: the service lookup and
     * HealthConnectManager.isHealthDataAvailable().
     */
    static String capability(Context context){
        try{
            HealthConnectManager manager=context.getSystemService(HealthConnectManager.class);
            if(manager==null)return "unavailable";
            return "available";
        }catch(RuntimeException|LinkageError unavailable){return "unavailable";}
    }

    private void finish(){
        if(--pending!=0)return;
        if(failed)result.put("error","unavailable");
        deliver.accept(new JSONObject(result).toString());
    }
}
