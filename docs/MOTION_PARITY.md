# Motion parity

The brief asked for "full motion parity" — the same level of motion detail as
the upstream apps. This file lists every animation in the build, why it exists,
and how it is switched off.

Everything lives in CSS. There is no animation library: no Framer Motion, no
GSAP, no Lottie, nothing extra in the bundle. That keeps the low-RAM target
(2–3 GB phones) realistic and keeps the offline build small.

## Token scale

Declared in `src/os.css`:

| Token | Value | Used for |
| --- | --- | --- |
| `--motion-fast` | `160ms` | press feedback, toasts, backdrop fade |
| `--motion-base` | `260ms` | page enter, cards, sheets |
| `--motion-slow` | `420ms` | progress and meter fills |
| `--motion-ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | enter / settle |
| `--motion-ease-out` | `cubic-bezier(0.16, 0.84, 0.44, 1)` | press and ring |

Keyframes: `os-rise`, `os-fade`, `os-press`, `os-bar`, `os-ring`, `os-sheet`,
`os-toast`, `os-skeleton`. The pre-existing `pop`, `rise` and `breathe`
keyframes are untouched.

## The eleven motion groups

| # | Group | Selector | Effect | Duration |
| --- | --- | --- | --- | --- |
| 1 | Page enter | `.wrap > *` | fade + 8 px lift on each navigation, via `@starting-style` | base |
| 2 | Sheet open | `.sheet[open] .sheet-frame`, `.sheet::backdrop` | 18 px lift with a slight scale; backdrop blur + fade | base / fast |
| 3 | List and card entry | `.card`, `.row-card`, `.note-list li`, `.event-list li`, `.timeline li`, `.plan-card`, `.subject-card`, `.skin-card` | rise, staggered 30 ms per item, capped at 120 ms so long lists never crawl | base |
| 4 | Press feedback | `.segmented button`, `.check-btn`, `.quick-add button`, `.tool-tile`, `.accent-swatch`, `.module-list label`, `.choice-chip` | 0.96 scale on `:active` with the fast curve | fast |
| 5 | Focus ring pulse | `.assistant-capture:focus-within .mic-button`, `.capture-send:focus-visible` | one expanding accent ring | 520 ms, once |
| 6 | Progress fills | `.progress-bar i`, `.bar-track i`, `.meter-fill`, `.urge-wave i` | `scaleX` from the left instead of a snap | slow |
| 7 | Toast | `.toast`, `.notice-bar` | 14 px rise | fast |
| 8 | Loading placeholder | `.skeleton`, `.loading-line` | 200% shimmer sweep | 1.4 s loop |
| 9 | Saved confirmation | `.review-panel.saved`, `.capture-reply.saved` | single 0.97 press pulse | 260 ms, once |
| 10 | Existing `life.css` breathe | decorative, wrapped in `@media (prefers-reduced-motion: no-preference)` upstream | 8 s loop | pre-existing |
| 11 | Existing screen transitions | `styles.css`, `details.css`, `mobile.css` | width, transform and pop transitions already in Daybloom | pre-existing |

## How motion is switched off

Two independent paths, both must work:

1. **Operating system flag.** `@media (prefers-reduced-motion: reduce)` blocks
   at the end of `src/os.css` set `animation: none !important` and
   `transition: none !important` for every group above, and drop the sheet
   backdrop blur. `src/mobile.css` already had a global reduced-motion block,
   which is kept.
2. **In-app setting.** Settings → Look & modules → **Reduce motion** writes
   `html.classList.toggle('reduce-motion')` (see the `useEffect` in
   `src/App.tsx`). The `html.reduce-motion *` rule then collapses animation and
   transition durations to 0.001 ms, so a user who wants no motion does not
   have to change the OS setting.

Both paths were type-checked and the CSS is in the built bundle. Neither was
observed in a real browser in this environment (no Chromium available). That is
recorded as **implemented**, not **tested**.

## Rules the motion follows

* No animation blocks input. Every effect is on `opacity`, `transform` or
  `box-shadow`, which the compositor can run without a layout pass.
* No animation changes the layout of a list after it mounts, so tapping
  targets do not move under a finger.
* Loops are limited to two places (`breathe` in `life.css`, the skeleton
  shimmer) and both honour reduced motion.
* Nothing flashes, strobes or exceeds three flashes per second.
* Motion never carries meaning on its own: the same state is always visible in
  text, colour or shape, so a reduced-motion user loses nothing.
* Card stagger is capped so a 200-row list still appears within 120 ms.

## Known gaps

| Gap | Status | Why |
| --- | --- | --- |
| View Transitions / shared-element transitions between pages | missing | needs the View Transitions API and a router; the app uses hash pages and must stay light |
| Drag-and-drop reorder animations on the board | missing | the board uses move buttons; drag needs pointer-event work not yet done |
| Animated chart interpolation | missing | charts redraw on data change, without tweening |
| Haptic feedback on press | missing | no `navigator.vibrate` usage; would need a device to verify |
| Motion in a real browser | not tested | no Chromium in this sandbox |
