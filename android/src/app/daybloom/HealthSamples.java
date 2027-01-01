package app.daybloom;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;

/** Keep one sample per instant and average readings, never add simultaneous BPM. */
final class HealthSamples {
    private static final class Point {
        final HealthTimeline.Source source;
        final double value;
        Point(HealthTimeline.Source source, double value) { this.source = source; this.value = value; }
    }
    private final Instant from, until;
    private final double min, max;
    private final TreeMap<Instant,Point> samples = new TreeMap<>();

    HealthSamples(Instant from, Instant until, double min, double max) {
        this.from = from;
        this.until = until;
        this.min = min;
        this.max = max;
    }
    void add(HealthTimeline.Source source, Instant at, double value) {
        if (at.isBefore(from) || !at.isBefore(until) || !Double.isFinite(value) || value < min || value > max) return;
        Point old = samples.get(at);
        if (old != null) {
            int rank = HealthTimeline.ORDER.compare(source, old.source);
            if (rank > 0 || rank == 0 && value >= old.value) return;
        } else if (samples.size() >= 100000) throw new IllegalArgumentException("too many samples");
        samples.put(at, new Point(source, value));
    }
    Map<String,Object> values(String key) {
        Map<String,Object> result = new LinkedHashMap<>();
        if (samples.isEmpty()) return result;
        double mean = 0, low = max, high = min;
        int count = 0;
        for (Point p : samples.values()) {
            mean += (p.value - mean) / ++count;
            low = Math.min(low, p.value);
            high = Math.max(high, p.value);
        }
        if ("heartRate".equals(key)) {
            result.put(key, (int)Math.round(samples.lastEntry().getValue().value));
            result.put("heartRateAvg", (int)Math.round(mean));
            result.put("heartRateMin", (int)Math.round(low));
            result.put("heartRateMax", (int)Math.round(high));
            result.put("heartRateSamples", count);
        } else result.put(key, (int)Math.round(mean));
        return result;
    }
    Map<String,Object> evidence(String unit) {
        Map<String,Object> row = new LinkedHashMap<>();
        if (samples.isEmpty()) return row;
        TreeSet<String> origins = new TreeSet<>();
        for (Point p : samples.values()) if (!p.source.origin.isEmpty() && origins.size() < 32) origins.add(p.source.origin);
        samples.lastEntry().getValue().source.describe(row);
        row.put("origins", new ArrayList<>(origins));
        row.put("at", samples.lastKey().toString());
        row.put("samples", samples.size());
        row.put("unit", unit);
        return row;
    }
}
