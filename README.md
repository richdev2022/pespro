# PRO FOOTBALL 2026

A PES-style arcade football game that runs as a single self-contained HTML5 app
(works in any browser, installable as a PWA on iPhone) and ships inside a
signed Android APK (WebView wrapper, landscape, fullscreen).

## What is included

| File | What it is |
| --- | --- |
| `src/` | Game source: HTML shell, CSS, and 9 JavaScript modules |
| `android/` | Android wrapper: `AndroidManifest.xml`, `MainActivity.java` (WebView), launcher icons, `build_apk.sh` |
| `scripts/` | Build + test tooling (`build_web.py`, `sim_test.js`, `shot_stats.js`, `gen_icons.py`, `fetch_tools.sh`) |
| `icon_512.png` | App icon source |

## Game features

- **3D low-poly stadium** (Three.js r149, fully generated at runtime — no asset files): striped pitch, goals with nets, corner flags, stands with instanced crowd, floodlights, LED ad boards, real-time shadows.
- **Game modes**: Quick Match, 8-club Cup tournament (QF → SF → Final, draw → penalty shootout, trophy celebration), 24-club Season League (46 rounds, full fixtures, standings, top scorers), standalone Penalty Shootout (best-of-5 + sudden death).
- **Match engine** (pure JS, headless-testable): 11 v 11 with formations (4-3-3, 4-4-2, 3-5-2, 4-2-3-1), stamina, sprint, dribbling, tackling + fouls, throw-ins, corners, goal kicks, free kicks, keeper AI with dives/parries/catches, post & crossbar physics, goal celebration + instant replay, commentary ticker, live stats (possession, shots, corners, fouls).
- **24 fictional clubs** with generated squads (18 players each, unique names per country, ratings, star players).
- **Controls**: floating touch joystick + PASS / SHOOT (hold for power) / THRU / SPRINT / SWITCH buttons; auto-switching; full keyboard fallback (WASD, J/K/L, Shift, Q, P).
- **Presentation**: PES-dark UI, scoreboard bug, radar minimap, power gauge, goal banners, synthesized crowd/whistle/kick audio (WebAudio, no files), camera modes (Dynamic, Broadcast, Side, Vertical) switchable in-match, quality auto-scaler for weak devices.
- **Persistence**: settings, cup and season progress saved in localStorage.

## Source layout (`src/js/`)

1. `data.js` — 24 teams, formations, squad generation, AI match simulator
2. `utils.js` — math, RNG, settings + storage
3. `audio.js` — WebAudio synthesized SFX + crowd ambience
4. `engine.js` — the match simulation (physics, AI, keeper, restarts, shootout) — pure JS, no THREE dependency
5. `renderer.js` — Three.js stadium, players, camera rig, replay, quality scaler
6. `controls.js` — touch joystick/buttons + keyboard
7. `ui.js` — screens, HUD, radar, overlays, shootout aim UI
8. `modes.js` — app controller: game loop, quick match, cup, season, penalties
9. `boot.js` — startup wiring

## Build

### Web (single file)
```bash
python3 scripts/build_web.py
# → dist/index.html  (and download/ProFootball2026.html)
```
Everything (CSS, JS, Three.js) is inlined; the file runs offline anywhere.

### Android APK
Requires JDK 17, Android build-tools r34 (aapt2, d8, zipalign, apksigner) and
`android.jar` from platform 34. `scripts/fetch_tools.sh` downloads all three
into `tools/` automatically (Google + Adoptium servers).

```bash
python3 scripts/build_web.py        # refresh dist/index.html first
bash android/build_apk.sh
# → download/ProFootball2026.apk  (signed with android/debug.keystore, v2+v3)
```

Install on a phone: copy the APK, open it, allow "install unknown apps" for
your file manager, install. Android 7.0+ (minSdk 24).

### iPhone / iPad
No Apple-signed IPA can be produced without macOS/Xcode and a paid Apple
Developer account — that is an Apple platform restriction, not a game one.
Instead: host `ProFootball2026.html` anywhere (or open it from Files), open it
in Safari → Share → **Add to Home Screen** → it launches fullscreen like an app.

### Tests
```bash
node scripts/sim_test.js     # engine: matches, restarts, shootout, data checks
node scripts/shot_stats.js   # gameplay balance stats over 24 matches
```

## Rebuild after editing the game

Edit files in `src/js/` → run `python3 scripts/build_web.py` → run
`bash android/build_apk.sh`. The APK build always packs the latest `dist/index.html`.
