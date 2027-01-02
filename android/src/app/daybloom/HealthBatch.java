package app.daybloom;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** A failed page or revoked grant withholds the entire corresponding metric, including provenance. */
final class HealthBatch {
    static final class Entry {
        final Map<String,Object> values = new LinkedHashMap<>(), evidence = new LinkedHashMap<>();
        boolean failed;
    }
    private final String day;
    private final Map<String,Entry> entries = new LinkedHashMap<>();
    HealthBatch(String day) { this.day = day; }
    Entry forKey(String key) { return entries.computeIfAbsent(key, ignored -> new Entry()); }
    Map<String,Object> release(Predicate<String> allowed) {
        Map<String,Object> result = new LinkedHashMap<>(), origins = new LinkedHashMap<>();
        List<String> missing = new ArrayList<>(), granted = new ArrayList<>();
        result.put("date", day);
        for (Map.Entry<String,Entry> item : entries.entrySet()) {
            String key = item.getKey();
            Entry entry = item.getValue();
            if (!allowed.test(key)) { missing.add(key); continue; }
            granted.add(key);
            if (entry.failed) { missing.add(key); continue; }
            result.putAll(entry.values);
            if (!entry.evidence.isEmpty()) origins.put(key, entry.evidence);
        }
        if (!missing.isEmpty()) result.put("unavailableMetrics", missing);
        if (!origins.isEmpty()) result.put("evidence", origins);
        result.put("grantedMetrics", granted);
        if (granted.isEmpty()) result.put("error", "permission");
        else if (!missing.isEmpty()) result.put("error", "unavailable");
        return result;
    }
}
