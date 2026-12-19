# Trail Rider 3D — 2027 Edition

A thrilling endless downhill mountain-bike runner built with Three.js and plain ES modules. Zero build step, offline-ready PWA, engineered for effortless comfort on both **mobile phones** and **laptops/desktops**.

## Run it
ES modules need a web server (opening `index.html` straight from disk will not work):

    python -m http.server 8000      # then open http://localhost:8000
    # or:  npm start

Three.js r160 (`three@0.160.0`) is bundled in `./vendor/three.module.js` and cached by `sw.js` for 100% offline play, Vercel static deployment, and mobile Home Screen install (`manifest.json`).

## Controls

### Desktop & Gamepad
| Action | Keyboard | Gamepad |
|---|---|---|
| Steer | A / D or Left / Right | Left Stick (analog) or D-pad |
| Pedal | W or Up (or Auto-Pedal in Settings) | RT or D-pad Up |
| Brake / Duck Arches | S or Down | LT or D-pad Down |
| Aero-Tuck (no braking) | Z or T | — |
| Jump / Tailwhip / Chain | Space (ramp lip = Perfect Launch; air = Tailwhip / E) | A (jump/whip) / X (whip) |
| Backflip / Tabletop | Q or S + Space (Backflip) · A/D + Space (Tabletop) | Y (Backflip) |
| Wheelie / Manual | M or V (on flat ground) | B |
| Turbo Boost (40%+) | Shift or X | LB or RB |
| Camera / Fullscreen / Restart / Pause | C · F · R · Esc / P | Select (Cam) · Start (Pause) |

### Mobile Touch (Edge-to-Edge Full-Viewport)
Three selectable touch modes in **Settings** (with **Auto-Pedal** ON by default, **Haptics**, and **Left-Handed Swap**):
1. **Thumb Drag + Swipe Tricks (Default):** Drag left thumb smoothly for analog steering; right thumb: **Tap** = Jump/Whip, **Swipe Up** = Backflip, **Swipe Side** = Tabletop, **Swipe Down & Hold** = Duck/Brake; glowing floating **Turbo** & **Wheelie** chips.
2. **Gyroscope Tilt-to-Steer:** Tilt phone to carve corners with 1-tap calibration.
3. **Classic Split Buttons:** Translucent floating thumb pads.

## 2027 Edition Highlights
- **5 Biomes & GLSL Sky Dome:** Pine Forest, Alpine Ridge (snow caps & flurries), Canyon Sunset (red-rock mesas), Twilight Peak (animated **Aurora Borealis**, starfield & volumetric headlight beam), and **Volcanic Caldera** (`3,000 m+`, lava fissures & rising embers), rendered with ACES Filmic tone mapping.
- **Living Mountain & Bike Craft:** Banked corner berms, animated velocity-driven rider scarf ribbon, glowing Turbo/Flow wheel energy ribbons, ragdoll wipeouts, and **Photo Mode** (free orbit + 1-click PNG capture).
- **Thriller Gameplay:** **AI Rival Bikers** with **Slipstream Drafting** & Overtake bonuses, **Low Fallen Tree Archways** (duck underneath!), **Rolling Rockslides**, **High-Risk Skinny Planks**, **HYPER-FLOW** state (`x3.5+` combo) with apex micro-slow-mo, **4 Bike Classes** (Trail, Downhill Tank, Dirt Jumper, Carbon Aero), and **4 Mutators** (Standard, Moon Gravity, Hyper Speed, Pro Daredevil).
- **Adaptive Procedural Music & Audio:** 3-layer Web Audio synth groove that ramps with speed/Flow and sweeps through a cinematic low-pass filter in mid-air, plus stereo Doppler close-call & overtake whooshes.
- **Ghost Challenges & Modes:** Endless, Daily Ride, 1.5 km Sprint, Zen Free Ride (Pause → **Finish & Bank**), **Shareable `TRG1:` Ghost Challenge Codes** (up to 200 samples / ~90 s), 3 Rotating Daily Missions, 12 Goals, and Top-5 Leaderboard.
- **SEO, GEO & Offline PWA:** Open Graph / Twitter Cards (`assets/og-image.png`), SVG & PNG app icons (`favicon.svg`, `assets/icon-192.png`, `assets/icon-512.png`), JSON-LD `@graph` (`WebSite`, `VideoGame`, `HowTo`, `FAQPage`), crawlable below-the-fold guide & FAQ, `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, security/caching headers in `vercel.json`, and Service Worker caching (`sw.js`).

## Project layout
    index.html          page, SEO/GEO meta + JSON-LD, Glassmorphic SVG HUD, guide & FAQ
    manifest.json       PWA Home Screen install manifest (SVG + PNG icons)
    sw.js               offline Service Worker cache
    favicon.svg         vector mountain-bike favicon
    robots.txt          search & AI crawler policy
    sitemap.xml         XML sitemap
    llms.txt            concise AI/LLM discovery guide
    llms-full.txt       complete reference for search & generative engines
    vercel.json         security, Content-Type & cache headers
    assets/             og-image.png (1200x630), icon-192.png, icon-512.png
    css/style.css       light/dark theme, edge-to-edge mobile layout, SVG HUD, radar, animations
    js/main.js          state machine, Photo Mode, Flow slow-mo, FPS guard, main loop
    js/config.js        5 biomes, 4 Bike Classes, 4 Mutators, 10 upgrades, 7 skins, 12 goals, missions
    js/track.js         PURE: banked berms, archways, rockslides, skinny planks, bridges, pickups
    js/physics.js       PURE: fixed-step sim, AI rivals, slipstream, tuck, Flow state, classes/mutators
    js/save.js          PURE: v1 compatible save, Ghost TRG1 codec, settings & leaderboard
    js/world.js         Three.js: GLSL sky/Aurora, ACES filmic, Volcanic biome, rivals, drag-orbit, Photo Mode
    js/bike.js          Three.js: 4 class silhouettes, cloth scarf, aero tuck, ragdoll crash, 3 tricks
    js/effects.js       Three.js: Dust, SkidTrail, and glowing WheelRibbon
    js/input.js         analog thumb-drag, stunt swipes, gyro tilt, haptics, analog Gamepad + rumble
    js/ui.js            SVG speed/turbo dial, 65 m hazard radar, trick gauge, Garage classes, Ghost UI
    js/audio.js         procedural 3-layer adaptive soundtrack, stereo Doppler whooshes & MTB SFX
    tests/sim.mjs       headless tests: node tests/sim.mjs  (or npm test)
