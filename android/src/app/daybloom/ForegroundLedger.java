package app.daybloom;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** Replays UsageEvents. Line-for-line port of src/lib/usageLedger.ts, which holds the
 * tested rules: device time is the wall-clock union of visible time, app time is per
 * app (apps may overlap), repeated transitions are deduped, moving between activities
 * of one app is not a new open, and screen-off, locked, out-of-window and reboot time
 * is never counted. Pure Java, so the rules can run on a host without Android. */
final class ForegroundLedger {
    enum Kind { RESUME, PAUSE, STOP, ON, OFF, LOCK, UNLOCK, STARTUP, SHUTDOWN }

    static final class Day {
        final Map<String,Long> apps = new LinkedHashMap<>();
        final Map<String,Integer> opens = new HashMap<>();
        // Per app, visible milliseconds in each local hour. Mirrors usageLedger.ts.
        final Map<String,long[]> appHours = new HashMap<>();
        final long[] hours = new long[24];
        int unlocks;
        long total;
        boolean partial, sawKeyguard;

        void device(int hour, long span) { hours[hour] += span; total += span; }
        void app(String pkg, long span) { apps.merge(pkg, span, Long::sum); }
        void open(String pkg) { opens.merge(pkg, 1, Integer::sum); }
        void appHour(String pkg, int hour, long span) {
            appHours.computeIfAbsent(pkg, k -> new long[24])[hour] += span;
        }
        int minutes() { return (int)Math.round(total / 60_000.0); }

        // Hourly bars sum to the device total, so largest remainder is right here.
        int[] round(long[] millis) { return distribute(millis, minutes()); }

        // v2 allows 120 minutes per device hour but only 60 per app hour.
        // Never collapse or cap the fall-back hour just to fit the schema.
        int[] appBars(String pkg) {
            long[] hourly = appHours.getOrDefault(pkg,new long[24]);
            int[] result = distribute(hourly,appMinutes(apps.getOrDefault(pkg,0L)));
            for (int n : result) if (n > 60) return null;
            return result;
        }
        private int[] distribute(long[] millis, int missing) {
            int[] result = new int[millis.length];
            List<Integer> order = new ArrayList<>();
            for (int i = 0; i < millis.length; i++) {
                result[i] = (int)(millis[i] / 60000);
                missing -= result[i];
                order.add(i);
            }
            order.sort((a, b) -> Long.compare(millis[b] % 60000, millis[a] % 60000));
            for (int i = 0; i < missing && i < order.size(); i++) result[order.get(i)]++;
            return result;
        }
        // Per app: apps overlap, so each app is rounded on its own.
        static int appMinutes(long millis) { return (int)Math.round(millis / 60_000.0); }
    }

    static boolean reached(int daily, int hourly, int opensLimit, int minutes, int peak, int opens, boolean partial) {
        boolean time = daily > 0 || (hourly <= 0 && opensLimit <= 0);
        return (time && minutes > 0 && minutes >= daily)
                || (!partial && ((hourly > 0 && peak >= hourly) || (opensLimit > 0 && opens >= opensLimit)));
    }

    // Ephemeral chronological screen signals, never app names or class names.
    final ArrayDeque<Map<String,Object>> signals = new ArrayDeque<>();
    boolean truncated;
    private Kind lastSignal;
    private void signal(long time, Kind kind) {
        if (kind == lastSignal) return;
        lastSignal = kind;
        if (signals.size() == 1536) { signals.removeFirst(); truncated = true; }
        Map<String,Object> item = new LinkedHashMap<>();
        item.put("at",time);
        item.put("kind",kind.name().toLowerCase(java.util.Locale.ROOT));
        signals.addLast(item);
    }
    private final ZoneId zone;
    private final long from;
    private final boolean secureAtBoot;
    private boolean keyguardEvents;
    // Mirrors usageLedger.ts and the bounded visit policy in Curbox.
    private static final long VISIT_EVIDENCE = 3 * 60 * 60 * 1000L, HANDOFF = 250;
    private final Map<String,Long> activities = new HashMap<>();
    private boolean expired;
    private String lastPackage;
    private long lastClosed;
    private final Map<String,Integer> counts = new HashMap<>();
    private boolean interactive = true, locked = false, hasSeenUnlock = false;
    private boolean seenBeforeFrom = false;
    private Long last = null;
    final Map<LocalDate, Day> days = new TreeMap<>();

    ForegroundLedger(ZoneId zone, long from) { this(zone, from, true); }
    ForegroundLedger(ZoneId zone, long from, boolean secureAtBoot) {
        this.zone = zone;
        this.from = from;
        this.secureAtBoot = secureAtBoot;
    }
    boolean reportsUnlocks() { return keyguardEvents; }

    private Day day(long time) {
        LocalDate date = Instant.ofEpochMilli(time).atZone(zone).toLocalDate();
        return days.computeIfAbsent(date, k -> new Day());
    }

    private void advance(long until) {
        if (last == null) return;
        long start = Math.max(last, from);
        if (start >= until || !interactive || locked || (counts.isEmpty() && !expired)) return;
        long at = start;
        while (at < until) {
            ZonedDateTime local = Instant.ofEpochMilli(at).atZone(zone);
            long boundary = local.withMinute(0).withSecond(0).withNano(0).plusHours(1).toInstant().toEpochMilli();
            long stop = Math.min(expire(at), Math.min(boundary > at ? boundary : at + 3_600_000L, until));
            Day day = days.computeIfAbsent(local.toLocalDate(), k -> new Day());
            if (expired) day.partial = true;
            if (counts.isEmpty()) { at = stop; continue; }
            day.device(local.getHour(), stop - at);
            for (String pkg : counts.keySet()) {
                day.app(pkg, stop - at);
                day.appHour(pkg, local.getHour(), stop - at);
            }
            at = stop;
        }
    }

    private void removeActivity(String pkg, String cls) {
        Iterator<String> it = activities.keySet().iterator();
        while (it.hasNext()) {
            String key = it.next();
            int sep = key.indexOf('\u0000');
            String p = key.substring(0, sep);
            String c = key.substring(sep + 1);
            if (!p.equals(pkg) || (cls != null && !c.equals(cls))) continue;
            it.remove();
            decrement(pkg);
        }
    }
    private void decrement(String pkg) {
        int before = counts.getOrDefault(pkg, 0);
        if (before <= 1) counts.remove(pkg);
        else counts.put(pkg, before - 1);
    }
    private long expire(long at) {
        long next = Long.MAX_VALUE;
        Iterator<Map.Entry<String,Long>> it = activities.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String,Long> activity = it.next();
            if (activity.getValue() > at) {
                next = Math.min(next, activity.getValue());
                continue;
            }
            String key = activity.getKey();
            it.remove();
            decrement(key.substring(0,key.indexOf('\u0000')));
            expired = true;
        }
        return next;
    }

    private void clear() {
        activities.clear();
        counts.clear();
        lastPackage = null;
        expired = false;
    }

    void event(long time, Kind kind, String pkg, String cls) {
        if (time < 0 || kind == null || (pkg != null && (pkg.length() > 450 || pkg.indexOf('\u0000') >= 0))
                || (cls != null && (cls.length() > 450 || cls.indexOf('\u0000') >= 0))) return;
        if (last != null && time < last) {
            if (last >= from) day(last).partial = true;
            return;
        }
        if (time <= from) seenBeforeFrom = true;
        advance(time);
        if (!activities.isEmpty()) expire(time);
        last = time;
        boolean inWindow = time >= from;
        if (kind != Kind.RESUME && kind != Kind.PAUSE && kind != Kind.STOP) signal(time,kind);
        if (inWindow && (kind==Kind.LOCK || kind==Kind.UNLOCK)) day(time).sawKeyguard = true;
        switch (kind) {
            case RESUME: {
                if (pkg == null || pkg.isEmpty()) break;
                String key = pkg + '\u0000' + (cls == null ? "" : cls);
                boolean handoff = pkg.equals(lastPackage) && time - lastClosed <= HANDOFF;
                lastPackage = null;
                expired = false;
                if (activities.put(key, time + VISIT_EVIDENCE) != null) break;
                int before = counts.getOrDefault(pkg, 0);
                counts.put(pkg, before + 1);
                if (before == 0 && !handoff && inWindow && interactive && !locked) day(time).open(pkg);
                break;
            }
            case PAUSE:
            case STOP:
                if (pkg != null && counts.containsKey(pkg)) {
                    removeActivity(pkg, cls);
                    if (!counts.containsKey(pkg)) { lastPackage = pkg; lastClosed = time; }
                }
                break;
            case ON:
                interactive = true;
                break;
            case OFF:
                lastPackage = null;
                expired = false;
                hasSeenUnlock = false;
                interactive = false;
                break;
            case LOCK:
                lastPackage = null;
                expired = false;
                keyguardEvents = true;
                locked = true;
                break;
            case UNLOCK:
                keyguardEvents = true;
                if (inWindow && (locked || !interactive || !hasSeenUnlock)) day(time).unlocks++;
                hasSeenUnlock = true;
                interactive = true;
                locked = false;
                break;
            case STARTUP:
                clear();
                interactive = true;
                locked = secureAtBoot;
                hasSeenUnlock = false;
                break;
            case SHUTDOWN:
                clear();
                interactive = false;
                break;
        }
    }

    /** Counts time up to end (never past it), then marks the first day partial when no
     * event at or before the window start was seen, because the state there is unknown. */
    void finish(long end) {
        advance(end);
        // The cursor moves to end. Without this an event at the same timestamp would count
        // the span from the previous cursor again, and a repeated finish would double count.
        if (last == null || end > last) last = end;
        if (from < end && !seenBeforeFrom) {
            days.computeIfAbsent(Instant.ofEpochMilli(from).atZone(zone).toLocalDate(), k -> new Day()).partial = true;
        }
    }
}
