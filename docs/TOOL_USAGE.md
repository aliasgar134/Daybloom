# Tool usage

An honest record of which tools were available, which were used, and what they
actually produced. No tool is claimed unless it was called in this session.

## Canva (connected)

The Canva connector was enabled for this session and **was used**, but only for
setup — no design assets were exported back into the app.

| Call | Result |
| --- | --- |
| `get_current_user` | user id `oUZt5SWMOxdYfiGp8ERByQ`, team id `oBZt5WdnPRR9e5yJ8eIvcA` |
| `get_user_capabilities` | `design_generation`, `image_generation`, `image_to_design_imports` enabled |
| `create_design` | created design **`DAHfZtYSfXE`**, title "Daybloom — Original design system 2027", custom **1080×1350**, 1 page |

What was **not** done with Canva:

* no element, text, shape or illustration was placed inside that design;
* no export job was started;
* no Canva-produced image, icon, mockup or PDF exists in this repository.

So the design system, the five new illustrations in `public/illustrations/`
(`habit-loop.svg`, `urge-wave.svg`, `sleep-regularity.svg`, `skin-barrier.svg`,
`watch-sources.svg`) and the icon set were authored directly as SVG and CSS in
the repository, not exported from Canva. The Canva design `DAHfZtYSfXE` is an
empty canvas left behind by the setup call; it can be filled in or discarded by
whoever has access to that Canva account.

The brief asked for Canva to be used "if available" for the design system,
icons, illustrations and mockups, then converted to real native UI. What
happened instead:

* **Design system** — built in CSS as tokens (`src/os.css`), then used by real
  components. It is native UI, not a rasterised mockup.
* **Icons** — the existing Lucide set (MIT) plus original Daybloom SVGs.
* **Illustrations** — five original SVGs, authored in-repo.
* **Mockups** — none were produced. The screenshots in `docs/*.png` are the
  app's own rendering, taken previously by the project's own Playwright
  spec (not re-run here).

## Other connectors (not used)

Supabase and Vercel were connected for the session but were **not called**.
Daybloom has no account system, no server database and no hosted deployment in
this brief — it is offline-first by requirement, so there was nothing for those
connectors to do. Nothing was deployed to Vercel and nothing was stored in
Supabase.

## Local tools

| Tool | Used for | Result |
| --- | --- | --- |
| bash / python3 | editing, scripting, probes | — |
| `npx tsc --noEmit` | type check | clean |
| `npm test` | unit tests (`node --experimental-strip-types --test`) | **70 pass / 0 fail** |
| `npm run build` | production web build + `dist/notices.txt` + `dist/sw.js` | succeeds |
| vite `--ssr` build | render the whole app in Node for jsdom tests | built |
| vite lib IIFE build | build a browser bundle for the jsdom interaction test | built (4.6 MB) |
| jsdom (installed with `npm i --no-save`) | render all 19 pages; drive the capture bar end to end | 19/19 pages rendered; save + undo verified |
| `gh api` / GitHub REST | re-confirm the four upstream revisions and fetch their licence texts into `docs/upstream/` | done |
| web search | verify the Health Connect permission strings and aggregation constants against Android documentation | done — see `docs/FEATURE_PARITY.md` |

## Tools that were **not** available

| Tool | Attempt | Consequence |
| --- | --- | --- |
| Chromium / Playwright browser | `npx playwright install chromium` exited 1 | `npm run test:e2e` (Playwright specs) **not run**; no browser-based visual or accessibility check in this session |
| javac / JDK | `javac` not found | Android Java **never compiled** |
| Android SDK / `ANDROID_HOME` | not set | **no APK built** |
| adb / a device or emulator | not found | **no device test**, no real Health Connect read, no real watch data |

Nothing in this repository should be read as claiming an APK was built or a
device was tested. `HANDOFF.md` lists exactly what still has to happen on a
machine that has those tools.
