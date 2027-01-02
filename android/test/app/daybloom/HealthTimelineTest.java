package app.daybloom;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import static app.daybloom.HealthTimeline.Kind.*;

public final class HealthTimelineTest {
    static final Instant start = Instant.parse("2026-11-01T00:00:00Z");
    static Instant at(int minutes) { return start.plusSeconds(minutes * 60L); }
    static HealthTimeline.Source source(String name, int rank, int first, int last) {
        return new HealthTimeline.Source(name, rank, at(first), at(last),
            ZoneOffset.ofHours(-4), ZoneOffset.ofHours(-5));
    }
    static void eq(Object expected, Object actual, String reason) {
        if (!java.util.Objects.equals(expected, actual))
            throw new AssertionError(reason + ": expected " + expected + " but got " + actual);
    }
    public static void main(String[] args) {
        HealthTimeline t = new HealthTimeline(start, at(720));
        HealthTimeline.Source watch = source("watch.alpha", 0, 0, 60);
        for (int i = 0; i < 2; i++) {
            t.add(watch, UNSTAGED);
            t.add(watch, SLEEPING, at(-40), at(30));
            t.add(watch, UNKNOWN, at(30), at(99));
        }
        t.add(source("phone.beta", 1, 300, 360), UNSTAGED);
        HealthTimeline.Summary sleep = t.summary();
        eq(0L, sleep.ms(LIGHT), "generic and unrecognised stages never become light");
        eq(1800000L, sleep.ms(SLEEPING), "duplicates and out-of-session stages clipped");
        eq(1800000L, sleep.ms(UNKNOWN), "unknown stays separate");
        eq(3600000L, sleep.ms(UNSTAGED), "missing stage tags");
        eq(120 * 60000L, sleep.covered, "do not bridge the four-hour gap");
        eq(2, sleep.periods, "distinct intervals");
        eq(false, sleep.measuredWindow(), "no continuous bedtime across records");
        eq(null, sleep.sleepMinutes(null), "incomplete stages are not a daily total");
        eq(null, sleep.sleepMinutes(360), "reject inflated aggregate");
        eq(78, sleep.sleepMinutes(78), "separately reported duration only");
        eq("-04:00", sleep.segments.get(0).get("startOffset"), "source start offset");
        eq("-05:00", sleep.segments.get(0).get("endOffset"), "source end offset");

        for (boolean reverse : new boolean[]{false,true}) {
            HealthTimeline clipped = new HealthTimeline(at(10), at(50));
            HealthTimeline.Source second = source("third.party", 2, 20, 60);
            if (reverse) clipped.add(watch, DEEP);
            clipped.add(second, REM);
            clipped.add(watch, UNSTAGED);
            if (!reverse) clipped.add(watch, DEEP);
            HealthTimeline.Summary report = clipped.summary();
            eq(40L * 60000, report.ms(DEEP), "source rank independent of order");
            eq(0L, report.ms(REM), "overlap excluded");
            eq(false, report.measuredWindow(), "window clipped at both ends");
            eq(40, report.sleepMinutes(80), "overstated platform total cannot duplicate sleep");
        }
        HealthTimeline interrupted = new HealthTimeline(start,at(12));
        interrupted.add(watch, LIGHT);
        eq(false, interrupted.summary().measuredWindow(), "never mark the end of the query as a wake time");
        HealthTimeline veryShort = new HealthTimeline(start, at(2));
        veryShort.add(watch, LIGHT, start, start.plusSeconds(29));
        veryShort.add(watch, DEEP, start.plusSeconds(29), start.plusSeconds(60));
        eq(1, veryShort.summary().sleepMinutes(null), "round only after union");
        HealthTimeline overnight = new HealthTimeline(start, at(720));
        HealthTimeline.Source a = source("watch.alpha", 0, 80, 500);
        overnight.add(a, UNSTAGED);
        overnight.add(a, LIGHT, at(80), at(160));
        overnight.add(a, AWAKE, at(160), at(180));
        overnight.add(a, DEEP, at(180), at(350));
        overnight.add(a, REM, at(350), at(500));
        eq(true, overnight.summary().measuredWindow(), "one measured night");
        eq(400, overnight.summary().sleepMinutes(null), "subtract awake once");
        HealthTimeline empty = new HealthTimeline(start, at(720));
        eq(null, empty.summary().sleepMinutes(null), "no records stay missing");
        eq(420, empty.summary().sleepMinutes(420), "aggregate without timestamps");
        eq(false, empty.summary().measuredWindow(), "duration only");
        HealthTimeline activity = new HealthTimeline(at(0), at(100));
        activity.add(source("a", 1, -30, 45), ACTIVITY);
        activity.add(source("b", 1, 30, 70), ACTIVITY);
        activity.add(source("c", 1, 90, 105), ACTIVITY);
        eq(80 * 60000L, activity.summary().covered, "clipped exercise union");
        eq(2, activity.summary().periods, "retain real gap");

        java.util.List<Map<String,Object>> windows = activity.summary().exerciseWindows();
        eq(2, windows.size(), "one workout per continuous span");
        eq(at(0).toString(), windows.get(0).get("start"), "clip left activity edge");
        eq(at(70).toString(), windows.get(0).get("end"), "merge overlap");
        eq(70, windows.get(0).get("minutes"), "combined minutes");
        eq(10, windows.get(1).get("minutes"), "clip right edge");
        eq(0, new HealthTimeline(at(0),at(9)).summary().exerciseWindows().size(), "missing activity");
        HealthSamples samples = new HealthSamples(start, at(60), 25, 260);
        samples.add(watch, at(-1), 77);
        samples.add(watch, at(60), 99);
        samples.add(watch, at(33), Double.NaN);
        samples.add(watch, at(36), 0);
        samples.add(watch, at(10), 60);
        samples.add(watch, at(10), 60);
        samples.add(source("second", 1, 0, 60), at(10), 90);
        samples.add(watch, at(20), 80);
        Map<String,Object> hr = samples.values("heartRate");
        eq(2, hr.get("heartRateSamples"), "duplicate and out-of-range sample count");
        eq(70, hr.get("heartRateAvg"), "never sum concurrent BPM");
        eq(80, hr.get("heartRate"), "actual most recent value");
        eq(60, hr.get("heartRateMin"), "minimum");
        eq(80, hr.get("heartRateMax"), "maximum");
        eq(at(20).toString(), samples.evidence("bpm").get("at"), "actual measurement time");
        eq(true, new HealthSamples(start, at(10), 0, 100).values("oxygen").isEmpty(), "missing oxygen");
        HealthBatch batch = new HealthBatch("2026-11-01");
        batch.forKey("STEPS").values.put("steps", 8);
        batch.forKey("SLEEP").values.put("sleep", 120);
        batch.forKey("SLEEP").evidence.put("origin", "example.watch");
        batch.forKey("HYDRATION").values.put("water", 900);
        batch.forKey("HYDRATION").failed = true;
        Map<String,Object> partial = batch.release(key -> !key.equals("SLEEP"));
        eq(8,partial.get("steps"),"granted complete reading");
        eq(false,partial.containsKey("sleep"),"revoke late measurement");
        eq(false,partial.containsKey("water"),"discard incomplete page");
        eq(false,partial.toString().contains("example.watch"),"revoke metadata too");
        eq("permission", batch.release(key -> false).get("error"), "all permissions revoked");
        System.out.println("PASS health timelines, fragmented sleep, source priority, clipping, missing stages, exercise union and sample deduplication.");
    }
}
