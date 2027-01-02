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
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Set;
import java.util.TreeSet;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import android.health.connect.datatypes.Metadata;
import android.health.connect.datatypes.IntervalRecord;
import android.health.connect.datatypes.InstantRecord;
import android.health.connect.datatypes.DataOrigin;
import android.health.connect.datatypes.Record;
import java.util.function.ToDoubleFunction;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.function.Consumer;
import java.util.function.ToIntFunction;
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
    private final Executor serial;
    private final Context context;
    private final HealthWindow range;
    private final HealthBatch batch;
    private HealthTimeline.Summary sleep;
    private Integer sleepTotal;
    private final Consumer<String> deliver;
    private int pending=1;
    private boolean delivered;

    /** Every optional read has a matching, pre-existing manifest permission. */
    private enum Metric {
        STEPS(HealthPermissions.READ_STEPS),
        SLEEP(HealthPermissions.READ_SLEEP),
        HYDRATION(HealthPermissions.READ_HYDRATION),
        HEART_RATE(HealthPermissions.READ_HEART_RATE),
        RESTING_HEART_RATE(HealthPermissions.READ_RESTING_HEART_RATE),
        HEART_RATE_VARIABILITY(HealthPermissions.READ_HEART_RATE_VARIABILITY),
        OXYGEN_SATURATION(HealthPermissions.READ_OXYGEN_SATURATION),
        ACTIVE_CALORIES_BURNED(HealthPermissions.READ_ACTIVE_CALORIES_BURNED),
        TOTAL_CALORIES_BURNED(HealthPermissions.READ_TOTAL_CALORIES_BURNED),
        DISTANCE(HealthPermissions.READ_DISTANCE),
        EXERCISE(HealthPermissions.READ_EXERCISE);
        final String permission;
        Metric(String permission){this.permission=permission;}
    }

    private HealthReader(Context context, String date, Executor serial, Consumer<String> callback){
        manager=context.getSystemService(HealthConnectManager.class);
        this.context = context;
        this.serial = serial;
        range = new HealthWindow(date, Instant.now(), ZoneId.systemDefault());
        batch = new HealthBatch(date);
        deliver = callback;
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
        try { return context.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED; }
        catch (RuntimeException denied) { return false; }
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
    static void read(Context context, String date, Consumer<String> deliver) {
        read(context, date, context.getMainExecutor(), deliver);
    }

    // All reader callbacks, including pagination, run on one serial executor.
    static void read(Context context, String date, Executor serial, Consumer<String> deliver) {
        serial.execute(() -> {
            try {
                if (!hasAccess(context)) { deliver.accept("{\"error\":\"permission\"}"); return; }
                HealthReader reader = new HealthReader(context, date, serial, deliver);
                reader.start();
            } catch (RuntimeException | LinkageError error) {
                deliver.accept("{\"error\":\"unavailable\"}");
            }
        });
    }

    private boolean canRead(Metric metric) {
        return allowed(context, metric.permission);
    }
    private HealthBatch.Entry entry(Metric metric) { return batch.forKey(metric.name()); }

    private void start() {
        for (Metric m : Metric.values()) {
            if (!canRead(m)) continue;
            entry(m);
            if (m != Metric.SLEEP && !range.dayEnd.isAfter(range.dayStart)) continue;
            switch (m) {
                case STEPS:
                    total(m, "steps", "steps", StepsRecord.STEPS_COUNT_TOTAL, HealthWindow::steps);
                    break;
                case HYDRATION:
                    total(m, "water", "ml", HydrationRecord.VOLUME_TOTAL, v -> HealthWindow.milliliters(v.getInLiters()));
                    break;
                case ACTIVE_CALORIES_BURNED:
                    total(m, "activeCalories", "kcal", ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL,
                        v -> HealthWindow.kilocalories(v.getInCalories()));
                    break;
                case TOTAL_CALORIES_BURNED:
                    total(m, "totalCalories", "kcal", TotalCaloriesBurnedRecord.ENERGY_TOTAL,
                        v -> HealthWindow.kilocalories(v.getInCalories()));
                    break;
                case DISTANCE:
                    total(m, "distance", "m", DistanceRecord.DISTANCE_TOTAL, v -> HealthWindow.meters(v.getInMeters()));
                    break;
                case SLEEP:
                    total(m, "sleep", "min", SleepSessionRecord.SLEEP_DURATION_TOTAL, HealthWindow::minutes);
                    sleepSessions();
                    break;
                case EXERCISE: exercise(); break;
                case HEART_RATE: heartRate(); break;
                case RESTING_HEART_RATE:
                    average(m, "restingHeartRate", "bpm", RestingHeartRateRecord.class,
                        RestingHeartRateRecord::getBeatsPerMinute, 1, 300);
                    break;
                case HEART_RATE_VARIABILITY:
                    average(m, "hrv", "ms", HeartRateVariabilityRmssdRecord.class,
                        HeartRateVariabilityRmssdRecord::getHeartRateVariabilityMillis, 0, 1000);
                    break;
                case OXYGEN_SATURATION:
                    average(m, "oxygen", "percent", OxygenSaturationRecord.class,
                        v -> v.getPercentage().getValue(), 0, 100);
                    break;
            }
        }
        finish();
    }

    private <T> void total(Metric metric, String key, String unit, AggregationType<T> type, ToIntFunction<T> convert) {
        boolean night = metric == Metric.SLEEP;
        Instant from = night ? range.sleepStart : range.dayStart;
        Instant until = night ? range.sleepEnd : range.dayEnd;
        HealthBatch.Entry part = entry(metric);
        pending++;
        try {
            TimeInstantRangeFilter filter = new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(until).build();
            AggregateRecordsRequest<T> request = new AggregateRecordsRequest.Builder<T>(filter).addAggregationType(type).build();
            manager.aggregate(request, serial, new OutcomeReceiver<AggregateRecordsResponse<T>,HealthConnectException>() {
                @Override public void onResult(AggregateRecordsResponse<T> response) {
                    try {
                        T value = response.get(type);
                        if (value != null && canRead(metric)) {
                            int amount = convert.applyAsInt(value);
                            if (night) sleepTotal = amount;
                            else part.values.put(key, amount);
                            Set<String> names = new TreeSet<>();
                            Set<DataOrigin> origins = response.getDataOrigins(type);
                            if (origins != null) for (DataOrigin o : origins) {
                                if (o.getPackageName() != null && names.size() < 32) names.add(o.getPackageName());
                            }
                            part.evidence.put("origins", new ArrayList<>(names));
                            part.evidence.put("from", from.toString());
                            part.evidence.put("until", until.toString());
                            part.evidence.put("unit", unit);
                            ZoneOffset offset = response.getZoneOffset(type);
                            if (offset != null) part.evidence.put("offset", offset.toString());
                        }
                    } catch (RuntimeException | LinkageError invalid) { part.failed = true; }
                    finish();
                }
                @Override public void onError(HealthConnectException error) { part.failed = true; finish(); }
            });
        } catch (RuntimeException | LinkageError unavailable) { part.failed = true; finish(); }
    }

    /** Never publish the first page as a complete day. Re-check access for every page. */
    private <T extends Record> void records(Metric metric, Class<T> type, Instant from, Instant until,
                                             Consumer<T> accept, Runnable complete) {
        HealthBatch.Entry part = entry(metric);
        pending++;
        class Pages implements OutcomeReceiver<ReadRecordsResponse<T>,HealthConnectException> {
            final Set<Long> tokens = new HashSet<>();
            void load(long token) {
                if (!canRead(metric) || !tokens.add(token) || tokens.size() > 24) { fail(); return; }
                try {
                    ReadRecordsRequestUsingFilters.Builder<T> query = new ReadRecordsRequestUsingFilters.Builder<>(type)
                        .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(until).build())
                        .setPageSize(500);
                    if (token != -1L) query.setPageToken(token);
                    manager.readRecords(query.build(), serial, this);
                } catch (RuntimeException | LinkageError unavailable) { fail(); }
            }
            void fail() { part.failed = true; finish(); }
            @Override public void onResult(ReadRecordsResponse<T> response) {
                if (!canRead(metric)) { fail(); return; }
                try {
                    for (T record : response.getRecords()) accept.accept(record);
                    if (response.getNextPageToken() != -1L) { load(response.getNextPageToken()); return; }
                    complete.run();
                } catch (RuntimeException | LinkageError invalid) { fail(); return; }
                finish();
            }
            @Override public void onError(HealthConnectException error) { fail(); }
        }
        new Pages().load(-1L);
    }

    private static int rank(Metadata metadata) {
        switch (metadata.getRecordingMethod()) {
            case Metadata.RECORDING_METHOD_ACTIVELY_RECORDED: return 0;
            case Metadata.RECORDING_METHOD_AUTOMATICALLY_RECORDED: return 1;
            case Metadata.RECORDING_METHOD_MANUAL_ENTRY: return 2;
            default: return 3;
        }
    }
    private static HealthTimeline.Source source(IntervalRecord r) {
        Metadata meta = r.getMetadata();
        return new HealthTimeline.Source(meta.getDataOrigin().getPackageName(), rank(meta),
            r.getStartTime(), r.getEndTime(), r.getStartZoneOffset(), r.getEndZoneOffset());
    }
    // The provider may select by record start. Include crossing sessions and
    // clip their actual intervals, without requesting beyond recent history.
    private static Instant lookback(Instant from) {
        Instant limit = Instant.now().minusSeconds(30 * 86400L - 60);
        Instant dayBefore = from.minusSeconds(86400);
        return dayBefore.isBefore(limit) ? limit : dayBefore;
    }
    private void exercise() {
        Metric metric = Metric.EXERCISE;
        HealthTimeline spans = new HealthTimeline(range.dayStart, range.dayEnd);
        records(metric, ExerciseSessionRecord.class, lookback(range.dayStart), range.dayEnd,
            r -> spans.add(source(r), HealthTimeline.Kind.ACTIVITY), () -> {
                HealthTimeline.Summary report = spans.summary();
                if (report.covered <= 0) return;
                entry(metric).values.put("exerciseMinutes", HealthTimeline.Summary.minutes(report.covered));
                if (!report.truncated) entry(metric).values.put("workouts", report.exerciseWindows());
                entry(metric).evidence.putAll(report.evidence());
            });
    }
    private void heartRate() {
        HealthSamples points = new HealthSamples(range.dayStart, range.dayEnd, 25, 260);
        records(Metric.HEART_RATE, HeartRateRecord.class, lookback(range.dayStart), range.dayEnd, r -> {
            HealthTimeline.Source origin = source(r);
            for (HeartRateRecord.HeartRateSample sample : r.getSamples())
                points.add(origin, sample.getTime(), sample.getBeatsPerMinute());
        }, () -> publish(Metric.HEART_RATE, points, "heartRate", "bpm"));
    }
    private <T extends InstantRecord> void average(Metric metric, String key, String unit,
                                                   Class<T> type, ToDoubleFunction<T> extract, double min, double max) {
        HealthSamples points = new HealthSamples(range.dayStart, range.dayEnd, min, max);
        records(metric, type, range.dayStart, range.dayEnd, r -> {
            Metadata meta = r.getMetadata();
            HealthTimeline.Source origin = new HealthTimeline.Source(meta.getDataOrigin().getPackageName(), rank(meta),
                r.getTime(), r.getTime(), r.getZoneOffset(), r.getZoneOffset());
            points.add(origin, r.getTime(), extract.applyAsDouble(r));
        }, () -> publish(metric, points, key, unit));
    }
    private void publish(Metric metric, HealthSamples points, String key, String unit) {
        entry(metric).values.putAll(points.values(key));
        entry(metric).evidence.putAll(points.evidence(unit));
    }

    private static HealthTimeline.Kind kind(int stage) {
        switch (stage) {
            case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_DEEP: return HealthTimeline.Kind.DEEP;
            case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_REM: return HealthTimeline.Kind.REM;
            case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING_LIGHT: return HealthTimeline.Kind.LIGHT;
            case SleepSessionRecord.StageType.STAGE_TYPE_SLEEPING: return HealthTimeline.Kind.SLEEPING;
            case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE:
            case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_IN_BED:
            case SleepSessionRecord.StageType.STAGE_TYPE_AWAKE_OUT_OF_BED: return HealthTimeline.Kind.AWAKE;
            default: return HealthTimeline.Kind.UNKNOWN;
        }
    }
    private void sleepSessions() {
        HealthTimeline spans = new HealthTimeline(range.sleepStart, range.sleepEnd);
        records(Metric.SLEEP, SleepSessionRecord.class, lookback(range.sleepStart), range.sleepEnd, r -> {
            HealthTimeline.Source origin = source(r);
            spans.add(origin, HealthTimeline.Kind.UNSTAGED);
            for (SleepSessionRecord.Stage stage : r.getStages())
                spans.add(origin, kind(stage.getType()), stage.getStartTime(), stage.getEndTime());
        }, () -> sleep = spans.summary());
    }

    private void publishSleep() {
        if (sleep == null) return;
        HealthBatch.Entry part = entry(Metric.SLEEP);
        if (part.failed) return;
        Integer minutes = sleep.sleepMinutes(sleepTotal);
        if (sleep.covered > 0) {
            part.evidence.putAll(sleep.evidence());
            for (HealthTimeline.Kind k : HealthTimeline.Kind.values()) {
                if (sleep.ms(k) > 0) part.evidence.put(k.name(), sleep.ms(k));
            }
        }
        if (minutes == null || minutes == 0) return;
        part.values.put("sleep", minutes);
        part.evidence.put("durationOnly", true);
        // Legacy journals accept two local timestamps only. Offset changes,
        // incomplete windows and multiple periods cannot round-trip safely.
        if (!sleep.measuredWindow()) return;
        Instant start = Instant.ofEpochMilli(sleep.first), end = Instant.ofEpochMilli(sleep.last);
        if (!start.atZone(range.zone).getOffset().equals(end.atZone(range.zone).getOffset())) return;
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss", java.util.Locale.ROOT);
        part.values.put("sleepStart", start.atZone(range.zone).format(fmt));
        part.values.put("sleepEnd", end.atZone(range.zone).format(fmt));
        part.evidence.put("durationOnly", false);
        // Generic sleep has no representable stage in the existing v2 model.
        // Keep its actual label in the evidence instead of fabricating light.
        if (sleep.ms(HealthTimeline.Kind.SLEEPING) > 0) return;
        Map<String,Integer> stages = new java.util.LinkedHashMap<>();
        for (HealthTimeline.Kind k : new HealthTimeline.Kind[]{HealthTimeline.Kind.DEEP, HealthTimeline.Kind.LIGHT,
                HealthTimeline.Kind.REM, HealthTimeline.Kind.AWAKE}) {
            stages.put(k.name().toLowerCase(java.util.Locale.ROOT), HealthTimeline.Summary.minutes(sleep.ms(k)));
        }
        part.values.put("sleepStages", stages);
    }

    static String capability(Context context) {
        return available(context) ? "available" : "unavailable";
    }

    private void finish() {
        if (--pending != 0 || delivered) return;
        delivered = true;
        try { publishSleep(); }
        catch (RuntimeException invalid) { entry(Metric.SLEEP).failed = true; }
        // Recheck each grant immediately before crossing the WebView bridge.
        context.getMainExecutor().execute(() -> {
            Map<String,Object> output = batch.release(key -> canRead(Metric.valueOf(key)));
            output.put("readAt", System.currentTimeMillis());
            output.put("zone", range.zone.getId());
            deliver.accept(new JSONObject(output).toString());
        });
    }
}
