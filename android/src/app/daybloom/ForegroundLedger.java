package app.daybloom;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/** Replays UsageEvents with one foreground app at a time. Explicit off and
 * lock events stop the clock, including while a paused activity is visible.
 * Pure Java so day boundaries and rounding can be tested without a phone. */
final class ForegroundLedger {
    enum Kind { RESUME, PAUSE, STOP, ON, OFF, LOCK, UNLOCK, STARTUP, SHUTDOWN }
    static final class Day {
        final Map<String,Long> apps = new LinkedHashMap<>();
        final long[] hours = new long[24];
        int unlocks;
        long total;
        void add(String pkg, int hour, long span) {
            hours[hour] += span;
            total += span;
            apps.merge(pkg, span, Long::sum);
        }
        int minutes() { return (int)Math.round(total / 60_000.0); }

        // Largest remainder keeps each chart consistent with the rounded total.
        int[] round(long[] millis) {
            int[] result = new int[millis.length];
            int missing = minutes();
            List<Integer> order = new ArrayList<>();
            for(int i = 0; i < millis.length; i++) {
                result[i] = (int)(millis[i] / 60000);
                missing -= result[i];
                order.add(i);
            }
            order.sort((a,b) -> Long.compare(millis[b]%60000, millis[a]%60000));
            for(int i = 0; i < missing; i++) result[order.get(i)]++;
            return result;
        }
    }

    private final ZoneId zone;
    private final long from;
    private final boolean secureAtBoot;
    private boolean keyguardEvents;
    private long last;
    private boolean interactive = true, locked = false;
    private String active, component;
    final Map<LocalDate, Day> days = new TreeMap<>();

    ForegroundLedger(ZoneId zone, long from) {
        this(zone, from, true);
    }
    ForegroundLedger(ZoneId zone, long from, boolean secureAtBoot) {
        this.zone = zone;
        this.from = from;
        this.secureAtBoot = secureAtBoot;
        last = 0;
    }
    boolean reportsUnlocks() { return keyguardEvents; }

    void event(long time, Kind kind, String pkg, String screen) {
        if (time < last) return;
        flush(time);
        switch(kind) {
            case RESUME:
                active = pkg;
                component = screen;
                break;
            case PAUSE:
            case STOP:
                // Android can resume the next activity before stopping the old one.
                if (pkg != null && pkg.equals(active) && (screen == null ||
                        component == null || screen.equals(component))) {
                    active = null;
                }
                break;
            case ON:
                interactive = true;
                break;
            case OFF:
                hasSeenUnlock = false;
                interactive = false;
                break;
            case LOCK:
                keyguardEvents = true;
                locked = true;
                break;
            case UNLOCK:
                keyguardEvents = true;
                if (time >= from && (locked || !interactive || !hasSeenUnlock)) {
                    LocalDate date = Instant.ofEpochMilli(time).atZone(zone).toLocalDate();
                    days.computeIfAbsent(date, k -> new Day()).unlocks++;
                }
                hasSeenUnlock = true;
                interactive = true;
                locked = false;
                break;
            case STARTUP:
                // Devices without a configured screen lock may never emit
                // KEYGUARD_HIDDEN. Always honour any explicit LOCK or OFF,
                // but only assume a locked boot when a credential is set.
                interactive = true;
                locked = secureAtBoot;
                hasSeenUnlock = false;
                active = null;
                break;
            case SHUTDOWN:
                active = null;
                interactive = false;
                break;
        }
    }
    private boolean hasSeenUnlock;
    void flush(long end) {
        if (end < last) return;
        long at = Math.max(from,last);
        last = end;
        if (!interactive || locked || active == null || active.isEmpty()) return;
        while (at < end) {
            ZonedDateTime local = Instant.ofEpochMilli(at).atZone(zone);
            long boundary = local.withMinute(0).withSecond(0).withNano(0)
                    .plusHours(1).toInstant().toEpochMilli();
            long until = Math.min(boundary > at ? boundary : at + 3600000, end);
            days.computeIfAbsent(local.toLocalDate(), k -> new Day())
                    .add(active, local.getHour(), until - at);
            at = until;
        }
    }
}
