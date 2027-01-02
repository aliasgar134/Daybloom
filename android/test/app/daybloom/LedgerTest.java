package app.daybloom;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Arrays;
import static app.daybloom.ForegroundLedger.Kind.*;

/** Host tests for ForegroundLedger. Mirrors tests/usageLedger.test.ts. Expectations were
 * derived by hand from the same rules. Run with scripts/test-android.sh (needs a JDK). */
public final class LedgerTest {
    private static final ZoneId utc = ZoneId.of("UTC");
    private static long time(String start) { return ZonedDateTime.parse(start).toInstant().toEpochMilli(); }
    private static long m(int minutes) { return 60_000L * minutes; }
    private static void same(long expected, long actual, String message) {
        if (expected != actual) throw new AssertionError(message + " expected " + expected + " but got " + actual);
    }
    private static long appMs(ForegroundLedger.Day d, String pkg) { return d.apps.getOrDefault(pkg, 0L); }
    private static int opens(ForegroundLedger.Day d, String pkg) { return d.opens.getOrDefault(pkg, 0); }

    // Same scenario as the TS test "repeated transitions and activities" plus lock and unlock.
    private static void transitionTest() {
        long t = time("2026-12-31T08:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t, RESUME, "a", "main");
        f.event(t + m(10), RESUME, "a", "modal");
        f.event(t + m(11), STOP, "a", "main");
        f.event(t + m(14), RESUME, "b", "second");
        f.event(t + m(15), PAUSE, "a", "modal");
        f.event(t + m(23), LOCK, null, null);
        f.event(t + m(23), OFF, null, null);
        f.event(t + m(33), ON, null, null);
        f.event(t + m(35), UNLOCK, null, null);
        f.event(t + m(35), UNLOCK, null, null);
        f.event(t + m(41), PAUSE, "b", "second");
        f.finish(t + m(60));
        ForegroundLedger.Day day = f.days.get(LocalDate.parse("2026-12-31"));
        same(29, day.minutes(), "device union: 10+1+3+1+8+6");
        same(m(15), appMs(day, "a"), "app a: 10+1+3+1");
        same(m(15), appMs(day, "b"), "app b: 1+8+6");
        same(m(29), day.hours[8], "hourly bucket");
        same(1, day.unlocks, "no double-counted unlocks");
        same(1, opens(day, "a"), "a opened once");
        same(1, opens(day, "b"), "b opened once");
    }

    // Two activities of one app overlap: union per app, one open.
    private static void overlapTest() {
        long t = time("2027-01-01T09:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t, RESUME, "com.a", "main");
        f.event(t + m(10), RESUME, "com.a", "detail");
        f.event(t + m(20), PAUSE, "com.a", "main");
        f.event(t + m(30), STOP, "com.a", "detail");
        f.finish(t + m(40));
        ForegroundLedger.Day day = f.days.get(LocalDate.parse("2027-01-01"));
        same(30, day.minutes(), "device minutes are the union");
        same(m(30), appMs(day, "com.a"), "app minutes are the union");
        same(1, opens(day, "com.a"), "switching activities is not an open");
    }

    // Split screen: both apps resumed for the same hour. Device 60, each app 60.
    private static void splitScreenTest() {
        long t = time("2027-01-01T09:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t, RESUME, "com.a", "A");
        f.event(t, RESUME, "com.b", "B");
        f.event(t + m(60), PAUSE, "com.a", "A");
        f.event(t + m(60), STOP, "com.b", "B");
        f.finish(t + m(60));
        ForegroundLedger.Day day = f.days.get(LocalDate.parse("2027-01-01"));
        same(60, day.minutes(), "split screen counts wall-clock time once");
        same(m(60), appMs(day, "com.a"), "app a");
        same(m(60), appMs(day, "com.b"), "app b");
    }

    // App minutes may overlap, so they must not be forced to add up to the device total.
    private static void roundingTest() {
        ForegroundLedger.Day day = new ForegroundLedger.Day();
        long span = m(40);
        day.device(9, m(60));
        day.app("x", span);
        day.app("y", span);
        same(60, day.minutes(), "device total");
        same(40, ForegroundLedger.Day.appMinutes(appMs(day, "x")), "x rounds on its own");
        same(80, ForegroundLedger.Day.appMinutes(appMs(day, "x")) + ForegroundLedger.Day.appMinutes(appMs(day, "y")), "overlap is kept");
        same(60, Arrays.stream(day.round(day.hours)).sum(), "hourly bars sum to the device total");
    }

    // Without an event at or before the window start, the first day is marked partial.
    private static void partialTest() {
        long t = time("2027-01-01T09:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t + m(5), RESUME, "com.a", "A");
        f.finish(t + m(20));
        ForegroundLedger.Day day = f.days.get(LocalDate.parse("2027-01-01"));
        if (!day.partial) throw new AssertionError("no state before the window must mark partial");
        same(15, day.minutes(), "counts from the first event");
    }

    private static void unprotectedBootTest() {
        long t = time("2027-01-01T07:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t, false);
        f.event(t, STARTUP, null, null);
        f.event(t + m(1), ON, null, null);
        f.event(t + m(2), RESUME, "reader", "main");
        f.event(t + m(9), OFF, null, null);
        f.event(t + m(15), ON, null, null);
        f.finish(t + m(18));
        ForegroundLedger.Day day = f.days.get(LocalDate.parse("2027-01-01"));
        same(10, day.minutes(), "no credential or keyguard events after boot");
        if (f.reportsUnlocks()) throw new AssertionError("unlock support must not be invented");
        f.event(t + m(18), LOCK, null, null);
        f.event(t + m(20), RESUME, "reader", "another");
        f.event(t + m(23), UNLOCK, null, null);
        f.finish(t + m(26));
        same(13, day.minutes(), "an explicit lock still wins on a device without a PIN");
        same(1, day.unlocks, "one actual unlock");
        if (!f.reportsUnlocks()) throw new AssertionError("real unlock was ignored");
    }

    private static void midnightTest() {
        long t = time("2026-12-31T23:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t - m(5), RESUME, "reading", "book");
        f.event(t + m(69), SHUTDOWN, null, null);
        f.event(t + m(120), STARTUP, null, null);
        f.event(t + m(121), RESUME, "home", "launcher");
        f.event(t + m(122), UNLOCK, null, null);
        f.finish(t + m(124));
        same(2, f.days.size(), "two days");
        same(60, f.days.get(LocalDate.parse("2026-12-31")).minutes(), "clamp prior day");
        ForegroundLedger.Day d = f.days.get(LocalDate.parse("2027-01-01"));
        same(11, d.minutes(), "ignore shutdown and lock");
        same(m(9), d.hours[0], "partial hour");
        same(m(2), d.hours[1], "post unlock");
    }

    private static void dstTest(String start, int hours, int repeatedHour, int minutes) {
        ZoneId ny = ZoneId.of("America/New_York");
        LocalDate date = LocalDate.parse(start);
        long midnight = date.atStartOfDay(ny).toInstant().toEpochMilli();
        ForegroundLedger ledger = new ForegroundLedger(ny, midnight);
        ledger.event(midnight, RESUME, "active", "app");
        // Confirm continued foreground use through the day. A single open
        // with no other event is now intentionally capped after three hours.
        long end = date.plusDays(1).atStartOfDay(ny).toInstant().toEpochMilli();
        for (long t = midnight + m(120); t < end; t += m(120)) ledger.event(t,RESUME,"active","app");
        ledger.finish(end);
        ForegroundLedger.Day d = ledger.days.get(date);
        same(hours * 60, d.minutes(), "DST day length");
        same(m(minutes), d.hours[repeatedHour], "hour in the DST shift");
        same(hours==25?0:1,d.appBars("active")==null?0:1,"omit unrepresentable app hour only");
        same(1,d.opens.get("active"),"a confirmed visit is still one open");
    }

    // Cursor regression: a repeated finish adds nothing, and a backwards event is ignored.
    private static void incrementalCursorTest() {
        long t = time("2027-01-01T09:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t, RESUME, "a", "A");
        f.finish(t + m(10));
        f.finish(t + m(10));
        f.event(t + m(10), PAUSE, "a", "A");
        f.event(t + m(5), RESUME, "b", "B");
        f.finish(t + m(20));
        f.finish(t + m(20));
        ForegroundLedger.Day day = f.days.get(LocalDate.parse("2027-01-01"));
        same(10, day.minutes(), "repeated finish and backwards event add nothing");
        same(1, opens(day, "a"), "a opened once");
        same(0, opens(day, "b"), "the backwards resume was ignored");
    }

    private static void staleIntervalTest() {
        long t = time("2027-01-01T08:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t, RESUME, "one", "a");
        f.event(t+m(150), RESUME, "two", "b");
        f.event(t+m(240), PAUSE, "two", "b");
        f.finish(t+m(360));
        ForegroundLedger.Day d = f.days.get(LocalDate.parse("2027-01-01"));
        same(240, d.minutes(), "stale visit cannot extend another app");
        same(m(180),appMs(d,"one"),"missing pause bounded");
        same(m(90),appMs(d,"two"),"preserve concurrent app");
        same(1,d.partial?1:0,"capped day is partial");
    }
    private static void handoffTest() {
        long t = time("2027-01-01T08:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t, RESUME, "one", "a");
        f.event(t+500, PAUSE, "one","a");
        f.event(t+600, RESUME,"one","b");
        f.event(t+800, STOP, "one","b");
        f.event(t+1200,RESUME,"one","b");
        f.finish(t+2000);
        ForegroundLedger.Day d = f.days.get(LocalDate.parse("2027-01-01"));
        same(2,d.opens.get("one"),"same-app handoff");
        same(1500,d.total,"skip real gaps");
    }
    private static void expiryAcrossMidnight() {
        long t = time("2027-01-01T21:00Z");
        ForegroundLedger f = new ForegroundLedger(utc, t);
        f.event(t,RESUME,"one","a");
        f.finish(t + m(120));
        f.finish(t + m(240));
        f.event(t+m(240),RESUME,"one","a");
        f.finish(t + m(300));
        ForegroundLedger.Day first = f.days.get(LocalDate.parse("2027-01-01"));
        ForegroundLedger.Day second = f.days.get(LocalDate.parse("2027-01-02"));
        same(180,first.minutes(),"end exactly at midnight");
        same(1,second.partial?1:0,"stale hour belongs to second day");
        same(60,second.minutes(),"renewed activity");
        same(1,second.opens.get("one"),"renewed open");
    }
    public static void main(String[] args) {
        same(0,ForegroundLedger.reached(0,18,0,22,13,4,false)?1:0,"hour-only remains under");
        same(1,ForegroundLedger.reached(0,18,0,22,18,4,false)?1:0,"hour-only reaches");
        same(0,ForegroundLedger.reached(0,18,3,22,18,4,true)?1:0,"partial opens unknown");
        same(1,ForegroundLedger.reached(0,18,3,22,-1,4,false)?1:0,"opens independent");
        same(1,ForegroundLedger.reached(0,0,0,1,-1,0,false)?1:0,"day away");
        staleIntervalTest();
        handoffTest();
        expiryAcrossMidnight();
        incrementalCursorTest();
        transitionTest();
        overlapTest();
        splitScreenTest();
        roundingTest();
        partialTest();
        midnightTest();
        unprotectedBootTest();
        dstTest("2026-03-08", 23, 2, 0);
        dstTest("2026-11-01", 25, 1, 120);
        System.out.println("14 Android ledger scenarios passed.");
    }
}
