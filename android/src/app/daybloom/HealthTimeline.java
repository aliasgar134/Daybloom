package app.daybloom;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/** Half-open, clipped intervals for one Health Connect query. Independent of Android for host tests. */
final class HealthTimeline {
    // A specific stage wins over a generic one. A tie in the same source
    // favours awake. Missing stage data never becomes a sleep stage.
    enum Kind {
        AWAKE(0), DEEP(0), REM(0), LIGHT(0), SLEEPING(1), UNKNOWN(2), UNSTAGED(3), ACTIVITY(0);
        final int priority;
        Kind(int priority) { this.priority = priority; }
    }

    static final class Source {
        final String origin;
        final int priority;
        final Instant start, end;
        final ZoneOffset startOffset, endOffset;

        Source(String origin, int priority, Instant start, Instant end, ZoneOffset startOffset, ZoneOffset endOffset) {
            this.origin = origin == null ? "" : origin;
            this.priority = priority;
            this.start = start;
            this.end = end;
            this.startOffset = startOffset;
            this.endOffset = endOffset;
        }
        void describe(Map<String,Object> row) {
            if (!origin.isEmpty()) row.put("origin", origin);
            if (startOffset != null) row.put("startOffset", startOffset.toString());
            if (endOffset != null) row.put("endOffset", endOffset.toString());
            row.put("recordStart", start.toString());
            row.put("recordEnd", end.toString());
        }
    }
    // Record order in a paginated response is not a source preference.
    static final Comparator<Source> ORDER = Comparator.comparingInt((Source s) -> s.priority)
        .thenComparing(s -> s.origin).thenComparing(s -> s.start).thenComparing(s -> s.end)
        .thenComparing(s -> String.valueOf(s.startOffset)).thenComparing(s -> String.valueOf(s.endOffset));

    private static final class Span {
        final Kind kind;
        final Source source;
        final long lo, hi;
        Span(Kind kind, Source source, long lo, long hi) {
            this.kind = kind;
            this.source = source;
            this.lo = lo;
            this.hi = hi;
        }
    }
    private static final class Edge {
        final long at;
        final Span span;
        final boolean start;
        Edge(long at, Span span, boolean start) { this.at = at; this.span = span; this.start = start; }
    }
    private final long from, until;
    private final List<Edge> edges = new ArrayList<>();

    HealthTimeline(Instant from, Instant until) {
        this.from = from.toEpochMilli();
        this.until = until.toEpochMilli();
        if (this.until < this.from) throw new IllegalArgumentException("reversed time window");
    }
    void add(Source source, Kind kind) { add(source, kind, source.start, source.end); }
    void add(Source source, Kind kind, Instant begin, Instant end) {
        long lo = Math.max(Math.max(from, source.start.toEpochMilli()), begin.toEpochMilli());
        long hi = Math.min(Math.min(until, source.end.toEpochMilli()), end.toEpochMilli());
        if (hi <= lo) return;
        // Abort this metric on extreme input instead of silently accepting a prefix.
        if (edges.size() >= 48000) throw new IllegalArgumentException("too many intervals");
        Span span = new Span(kind, source, lo, hi);
        edges.add(new Edge(lo, span, true));
        edges.add(new Edge(hi, span, false));
    }
    Summary summary() {
        Summary out = new Summary(from, until);
        // Identical spans can share a set entry. They start and finish at the same instant.
        TreeSet<Span> active = new TreeSet<>(Comparator.comparingInt((Span s) -> s.kind.priority)
            .thenComparing(s -> s.source, ORDER).thenComparing(s -> s.kind)
            .thenComparingLong(s -> s.lo).thenComparingLong(s -> s.hi));
        Collections.sort(edges, Comparator.comparingLong(e -> e.at));
        long cursor = from;
        for (Edge e : edges) {
            if (cursor < e.at && !active.isEmpty()) out.add(cursor, e.at, active.first());
            cursor = e.at;
            if (e.start) active.add(e.span);
            else active.remove(e.span);
        }
        return out;
    }

    static final class Summary {
        private final long from, until;
        Summary(long from, long until) { this.from = from; this.until = until; }
        private final Map<Kind,Long> byKind = new EnumMap<>(Kind.class);
        final List<Map<String,Object>> segments = new ArrayList<>();
        final Set<String> origins = new TreeSet<>();
        long covered, first, last;
        int periods;
        boolean truncated, clipped;
        long ms(Kind kind) { return byKind.getOrDefault(kind, 0L); }
        private void add(long lo, long hi, Span span) {
            if (covered == 0) first = lo;
            if (covered == 0 || lo != last) periods++;
            covered += hi - lo;
            last = hi;
            byKind.put(span.kind, ms(span.kind) + hi - lo);
            if (!span.source.origin.isEmpty() && origins.size() < 32) origins.add(span.source.origin);
            if (span.source.start.toEpochMilli() < from || span.source.end.toEpochMilli() > until) clipped = true;
            // Cap the audit trail separately from the complete numerical calculation.
            if (segments.size() < 96) {
                Map<String,Object> item = new LinkedHashMap<>();
                span.source.describe(item);
                item.put("start", Instant.ofEpochMilli(lo).toString());
                item.put("end", Instant.ofEpochMilli(hi).toString());
                item.put("kind", span.kind.name());
                segments.add(item);
            } else truncated = true;
        }
        boolean measuredWindow() {
            return periods == 1 && !clipped && ms(Kind.UNSTAGED) == 0 && ms(Kind.UNKNOWN) == 0;
        }
        long asleep() { return ms(Kind.SLEEPING) + ms(Kind.LIGHT) + ms(Kind.DEEP) + ms(Kind.REM); }
        static int minutes(long ms) { return (int)Math.round(ms / 60000d); }
        Integer sleepMinutes(Integer aggregate) {
            if (covered > 0 && ms(Kind.UNSTAGED) == 0 && ms(Kind.UNKNOWN) == 0) {
                return asleep() > 0 ? minutes(asleep()) : null;
            }
            // The platform may supply only a duration. Never derive a full
            // night from incomplete annotation, or trust an inflated sum.
            if (aggregate == null || aggregate <= 0 || aggregate > 1440) return null;
            if (covered > 0 && (aggregate < minutes(asleep()) || aggregate > minutes(covered - ms(Kind.AWAKE)))) return null;
            return aggregate;
        }
        // Legacy callers expect a workout list. Give them actual disjoint
        // activity windows only, with no user titles, routes or invented gaps.
        List<Map<String,Object>> exerciseWindows() {
            List<Map<String,Object>> result = new ArrayList<>();
            if (truncated || ms(Kind.ACTIVITY) != covered) return result;
            long start = 0, end = 0;
            for (Map<String,Object> segment : segments) {
                long lo = Instant.parse((String)segment.get("start")).toEpochMilli();
                if (result.isEmpty() || lo != end) {
                    start = lo;
                    Map<String,Object> window = new LinkedHashMap<>();
                    window.put("start", segment.get("start"));
                    window.put("title", "Exercise");
                    result.add(window);
                }
                end = Instant.parse((String)segment.get("end")).toEpochMilli();
                Map<String,Object> window = result.get(result.size() - 1);
                window.put("end", segment.get("end"));
                window.put("minutes", minutes(end - start));
            }
            return result;
        }
        Map<String,Object> evidence() {
            Map<String,Object> row = new LinkedHashMap<>();
            row.put("origins", new ArrayList<>(origins));
            row.put("periods", periods);
            row.put("coveredMs", covered);
            row.put("segments", segments);
            row.put("truncated", truncated);
            row.put("clipped", clipped);
            row.put("unit", "min");
            return row;
        }
    }
}
