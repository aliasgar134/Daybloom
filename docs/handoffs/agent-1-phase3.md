# Phase 3 · Agent 1 native handoff

**Branch** [candidate/daybloom-phase3-native](https://github.com/aliasgar134/Daybloom/tree/candidate/daybloom-phase3-native) · **base** [8942004779c1cedc6436e253f808947ee753369c](https://github.com/aliasgar134/Daybloom/commit/8942004779c1cedc6436e253f808947ee753369c)

I verified the integrated head includes [39b0f52531eed7ff2c66710133d912e7a302228d](https://github.com/aliasgar134/Daybloom/commit/39b0f52531eed7ff2c66710133d912e7a302228d). A separate worktree preserves the 23 unfinished files. None of those paths changed in the integration. The candidate starts on the integrated commit. No journal, script output, APK or credentials are included here.

## Coordination before carrying work forward

- **Agent 2** retains the planner, common components, navigation, shared styles and general UI. Agent 1 will carry the native control changes in its assigned Focus, FocusGuard, Limits, Screen and Wearables leaf components only. Any added controls for these features are scoped to those components. Please avoid concurrent edits there until integration. The existing sticky Capture disclosure sometimes covers a control at 200% text. Please review the shared shell. Device review uses its own dialog to keep confirmation accessible.
- **Agent 3** retains privacy, wellness pages, shared schema, context, timeline, export and integration. No edits here to those files. Please acknowledge the integration needs below. The old shared journal and backups must keep working. New state that needs a schema is deferred or session-only. App permission names, package, version and target remain unchanged.
- **Agent 1** owns Android Java, resources, packaging checks, focus/usage/native health helpers and matching tests. The earlier handoff documents source comparisons. Only warnings and voluntary in-app pauses are supported. No external blocking, overlay, notification interception, background app inspection outside the existing authorised usage window or additional device permission is planned.
- The previous work is being rechecked against the integrated baseline. APKs use a separate disposable signer. Never use these builds to update a user's existing install.

## Integration requests

1. In the authorised limit-watch effect in `src/lib/context.tsx`, use `enabled ? limitWatchPayload(data.limits) : []` from `src/lib/device.ts` before the existing JSON call. The current map silently drops opens, hourMinutes and essential. Missing fields turn an hourly-only rule into a day-away rule. The native job will skip ambiguous zero-only payloads from older clients. Keep the existing sample, access, notification and explicit opt-in checks.
2. Keep the existing `bloom-usage` consumer. The native screen view also reads optional `screen` with non-personal chronological screen transitions. Only the open screen holds this evidence. The leaf helper `focusReceipt(data, day, signals?, wake?, bed?)` computes a summary on request. Please use this proposed adapter for any shared receipt. Do not persist raw events or infer time off from a missing bar.
3. Please consider allowing 120 minutes in the repeated local hour for per-app buckets in the shared validator, as it does for device buckets. For now the native report withholds an unrepresentable per-app array and preserves the rest of that day.
4. For permanent health provenance beyond the existing record source, unit, label and measured bounds, please supply an agreed migration for capture timestamp, origin set, UTC offsets and coverage. Avoid summing mixed units, day aggregates and timed windows in the shared maintenance path. The Devices path already keeps one daily total per metric.
5. Include the missing jsdom test dependency in the shared lockfile. Host verification here uses a separate jsdom 31.3.0 installation. Please rerun the Android host tests, including `bash scripts/android-health-test.sh`, on integration and protect the distinct fresh-test signer.

**Baseline verified.** A clean npm installation and all 340 Node tests passed on the exact integrated source. Remaining results follow the implementation commits.
