# Bullies Royale — Art Bible & Engineering Contract (main-menu scene)

Read this whole file before touching code. It is the single source of truth for every builder.

## 1. The shot we are selling
A browser game main menu (three.js, WebGL2) that must look like a AAA / Unreal-Engine-quality game on an
**iPhone in landscape** (CSS viewport ~852×393, DPR 3). Behind the menu UI runs a live cinematic:

1. **Drone flythrough (0 → 17 s):** a smooth, stable drone glides down a neon-drenched grand avenue of a
   cyberpunk megacity **built in Hell**, between towering skyscrapers, past holographic billboards, kanji
   and English neon, rivers of lava in the streets, flying-car light trails, smoke stacks belching fire.
   It is night; the sky is a churning blood-red / black smoke ceiling lit from below by hellfire.
2. **Approach (17 → 23 s):** the drone rises up the face of a colossal **art-deco skyscraper**
   (Empire-State-like massing: setbacks, vertical piers, stepped crown, a mast/spire) and crests the roof
   to reveal, on its rooftop, a **giant WWE-style wrestling ring (10.6 m inside the ropes = 3× the area of a
   normal ring)** under a lighting truss, pyro jets and LED screens.
3. **Ringside (23 s → forever):** a dynamic ringside camera follows a **2-vs-2 brawl**: two American bullies
   (varsity quarterback, linebacker meathead) vs two Japanese bullies (bōsōzoku leader, yakuza intern),
   fighting with classic wrestling moves plus stereotyped bully moves (trip-and-point, atomic wedgie,
   locker-stuffer mime, noogie, wet willie, engine-rev taunt, pompadour headbutt, bow-and-sucker-punch,
   upside-down shakedown). **The camera never shakes**: no noise, no impact jolts — only smooth
   dolly/orbit/crane moves and easing. Smooth cuts are allowed.

Mood words: infernal, neon-noir, operatic, swaggering, funny-mean (bullies are cartoon villains, not gore).
No blood/gore. No profanity anywhere (text, signs, names). Music will be industrial metal (user-provided).

Style reference words (do not copy any specific game): "cinematic stylised realism" — chunky readable
silhouettes like a modern AAA brawler/hero game, PBR materials, heavy bloom on emissives, deep contrast,
volumetric haze, wet reflective surfaces, embers in the air.

## 2. World layout (all numbers live in `src/config.js` — import them, never duplicate)
- Units metres, +Y up. Tower centred at x=0,z=0; roof deck top at `ROOF_Y` = 300; deck is `TOWER.deckSize` (46 m) square.
- Ring centred on the deck; mat surface at `MAT_Y`; inner width `RING.inner` 10.6 m; ropes at `RING.ropeHeights`.
- Fighters stand on `MAT_Y` and must stay within `FIGHT_HALF` of the centre on x and z.
- The drone starts far down the avenue on −Z and flies toward +Z. The avenue (`AVENUE`) and the
  `DRONE_CORRIDOR` polyline (radius 38 m) must stay clear of all geometry. Use `distToDroneCorridor()`.
- Inside `CITY.nearRadius` (260 m) buildings stay below `ROOF_Y − 25` so the arena towers over its block;
  beyond `CITY.megaMinRadius` (600 m) "hero" mega-towers may reach 720 m (Shanghai-like supertall silhouettes
  — twisted towers, needle with spheres, bottle-opener-ish voids — original designs only).
- Spire/mast of the tower stands off-centre behind the ring (+Z side, `TOWER.spireOffset`).

## 3. Light & colour (keep every module consistent)
- **Hell-sun:** a burning black eclipse (dark disc with a roaring orange-white corona) low in the sky at
  direction `normalize(0.25, 0.16, 1.0)` (i.e. behind the tower as seen from the drone start), so the
  approach is backlit and silhouettes get hot rims. The global directional "key" (warm `#ff6a2a`, modest
  intensity) comes from that direction. It casts **no** shadows (city is too large).
- **Underglow:** lava streets + neon fill the haze from below: magenta/cyan/amber bounce. Hemisphere light:
  sky `#5a1010`-ish, ground `#ff3a10`-ish, low intensity.
- **Ring lighting:** the arena owns the only shadow-casting light(s): a truss spot rig over the ring
  (warm white key + coloured accents, magenta from one side, cyan from the other — team colours are fine),
  tight shadow frustum around the ring only. Characters must read clearly: rim + key + fill.
- `scene.environment` = PMREM env map made by atmosphere.js from its own sky (so metal/wet surfaces reflect hell).
- Fog: `FogExp2` with `PALETTE.fog`; custom ShaderMaterials must include three's fog chunks.
- Tone mapping: post.js owns it (ACES Filmic or AgX, exposure tuned). Bloom: strong on emissives, threshold
  high enough that skin/clothes do not glow. Colour grade: crush blacks slightly, lift reds/oranges,
  teal-magenta split in neon.
- Palette: `PALETTE` in config.js. Neon colours: magenta, cyan, purple, amber; acid green only as rare accent.

## 4. Performance budget (iPhone 13–16, Safari, WebGL2) — hard rules
- Target 60 fps at `med` quality on iPhone 14; never below 30. Adaptive DPR exists in main.js — don't fight it.
- Whole-scene draw calls ≤ `quality.maxDrawCalls` (med 260). Triangles ≤ 1.2 M visible at med.
  Rough per-module call budgets (med): city 70, arena 70, characters 4×15 = 60, atmosphere+fx 25. Post is budgeted by
  cost, not calls: 16 small passes at med ≈ 3–4 full-resolution passes (bloom mips at ≤ half res, shafts at quarter).
- Use `InstancedMesh`, merged geometry (`BufferGeometryUtils.mergeGeometries`), texture atlases, shader-based
  procedural windows instead of thousands of meshes. Prefer one material per family.
- No per-frame allocations in `update()` (no `new Vector3` per frame). `update(dt, t)` must accept dt = 0.
- Textures: procedural via canvas/shader, max 2048², power-of-two, `anisotropy` ≤ 4. Respect `ctx.quality`.
- Shadow maps only from the arena's ring light (`quality.shadows`, `quality.shadowMapSize`).
- Particles via `THREE.Points` or instanced quads with additive blending, counts × `quality.particles`.

## 5. Code rules
- Plain ES modules, no build step, no new dependencies, no network fetches (works offline / file hosts).
  `import * as THREE from 'three'`; addons via `'three/addons/...'` (vendored r187 in `vendor/three`).
  Do **not** import anything WebGPU/TSL (`three/webgpu`, `three/tsl`).
- Deterministic: all randomness from `ctx.rng` or `ctx.layout.makeRng(seed)`; animation driven by `t`/dt so
  `?time=T` screenshots are reproducible.
- Each module adds its own objects to `ctx.scene`, tolerates others being absent, never edits files it does not own.
- Module factories may be async. Errors are caught by main.js and the module is skipped — keep them from happening.
- `ctx.events`: listen to `'phase'` (camera phase: 'drone' | 'approach' | 'ringside'), `'impact'`
  (`{position, strength, kind}` emitted by the fight director on hits/slams — fx may spawn sparks/dust, ring
  ropes may wobble, ring LEDs may flash; **camera must NOT shake**), `'play'` (menu FIGHT pressed), `'skip'`
  (user skipped the intro → camera goes smoothly to ringside), `'focusFighter'` (`{id}` or `{id:null}` — roster UI
  highlights a bully; the camera may favour that fighter, the UI may show a nameplate), `'quality'` (`{tier}`).
- Optional character hooks (the animation builder calls them only if present): `bully.setExpression(name)` with
  name in `neutral|smug|shout|hurt|laugh`, `bully.showProp(name, visible)` (e.g. QB `'football'`),
  `bully.sockets` = `{ handL, handR, head, chest, waist }` Object3Ds for attaching/aiming grabs, and
  `bully.meta` = roster entry from `src/data/roster.js`.

## 6. Testing (mandatory for every builder)
```
node tools/shot.mjs --times 3,12,20,30,45 --out <dir> --label <name> [--params "only=arena,atmosphere&cam=ring"]
```
- Loads `index.html?time=T&freeze=1` in headless Chromium (SwiftShader WebGL2) at 852×393, waits for ready,
  saves PNGs, prints JSON with draw calls, triangles, module status, console errors. **Open the PNGs with the
  Read tool and look at them.** Iterate until the result would impress an AAA art director.
- URL params: `time`, `freeze`, `q=low|med|high`, `only=<comma list of atmosphere,city,arena,characters,fx>`,
  `noui=1`, `nopost=1`, `campos=x,y,z&look=x,y,z` (fixed debug camera, overrides the director),
  `cam=drone|approach|ring` (force a camera mode), `seed`.
- `window.__BR.stats()` gives calls/triangles; `window.__BR.errors` lists failed modules.
- SwiftShader is slow and has no MSAA of note — judge composition, colour, form and detail, not frame rate.

## 7. File ownership
| Builder | Owns |
|---|---|
| Atmosphere & Look | `src/world/atmosphere.js`, `src/world/fx.js`, `src/engine/post.js`, `src/engine/*` (new helpers) |
| City | `src/world/city.js`, `src/world/city/*` |
| Arena | `src/world/arena.js`, `src/world/arena/*` |
| Characters | `src/characters/bullies.js`, `src/characters/models/*` |
| Animation | `src/characters/fight.js`, `src/characters/anim/*` |
| Cinematography | `src/camera/director.js`, `src/camera/*` |
| UI & Audio | `src/ui/*`, `css/menu.css`, `assets/audio/README.md` (and the `#ui` markup it creates at runtime) |
| Lead (do not edit) | `index.html`, `src/main.js`, `src/config.js`, `src/characters/rig.js`, `src/data/roster.js`, `tools/*`, this file |

If you need a change in a lead-owned file, do not edit it: describe the exact change in your final report
under "requests". Small helpers you need go in your own folder.

## 8. Cultural & IP guidance
- Bullies are affectionate stereotypes played for comedy: swagger, mime, taunts. Never slurs, never real
  gangs' or clans' crests, no rising-sun flag, no real sports teams/brands/logos/players.
- Japanese text must be correct: 天上天下唯我独尊 (tenjō tenge yuiga dokuson), 喧嘩上等 (kenka jōtō),
  夜露死苦 (yoroshiku), 暴走族 (bōsōzoku), 番長 (banchō). City neon can use plausible Japanese/Chinese/English
  shop words (拉麺, 居酒屋, 地獄, 夜市, 酒, 电子, HELL MART, NOODLES, CYBER-DOC, OPEN 24/7 — no real brands).
- The skyscraper is Empire-State-*like* (art-deco massing language), not a replica; the city is NYC/Shanghai-*like*.
- Roster details: `src/data/roster.js`.

## 9. world-taste process (adopted — overrides earlier wording where they conflict)
The project follows the world-taste skill (MIT, https://github.com/StarKnightt/world-taste): declare → one art
direction with numbers → real references per camera → build → real-browser check → separate critic, capped rounds.

```
WORLD:      A hell-cyberpunk megacity (NYC/Shanghai massing) seen from the roof of an art-deco supertall, where a
            giant wrestling ring hosts a 2v2 bully brawl.
TIME:       Night under a burning eclipse; churning smoke ceiling lit from below by hellfire; dry air full of embers.
HERO SHOT:  Low three-quarter ringside view: Team USA vs Team Japan mid-brawl under truss spotlights, ropes and a
            turnbuckle in the foreground, skyline + eclipse corona behind them (menu on the left third).
DIRECTION:  "Infernal neon night" (custom; derived from #5 Neon night street + #17 volcanic, numbers below)
CAMERA:     Low drone through the avenue canyon (opening) → eye-level ringside (the rest).
DIALS:      REALISM 6 · DENSITY 8 · LIFE 8
```

**Direction "Infernal neon night"** (starting numbers; only a check moves them)
- Sun: the hell-eclipse, elevation ≈ 9°, toward +Z (behind the tower from the drone start). Colour `#ff6a2a`,
  intensity ≈ 1.2 — it is a backlight/rim, not a flood.
- Fill: `HemisphereLight(sky #3a2440, ground #ff4a1a, 0.4)` (violet sky after the first check) — lava bounce from below. Never a bright AmbientLight.
- Fog: `#4d3b44` dusky mauve (was #3a0a0c — measured as monochrome red), FogExp2 ≈ 0.00035 for this 5 km world; far towers fade toward the sky colour behind them,
  and haze toward the eclipse is hotter/brighter than haze away from it (one constant fog colour looks fake).
- Exposure: 1.05 with ACES Filmic.
- Palette: blood-red/oxide sky, ember orange, **neon magenta + cyan as the cool counterweight**, warm near-black
  (never pure black). Saturation lives in a few places (neon, lava, corona) — not everywhere.
- Signature: neon and lava reflected on wet rooftop and street; silhouettes rimmed by the eclipse corona.
- Kills it: everything the same red; pure-black voids; bloom on everything; a frame that reads as a dark rectangle.
  Check targets: mean brightness of hero/wide frames ≥ 0.18, saturation ≤ 0.6 on average, near-black pixels < 8%.

**Non-negotiables (from world-taste; these override §3/§4 where they differ)**
- Post: only tone mapping, bloom on real light sources (neon, fire, lava, corona, spotlights; threshold so skin and
  cloth never glow), fog, colour grade kept gentle, then FXAA/SMAA last. **No film grain, no chromatic aberration,
  no vignette crush, no painterly filters, no motion blur.**
- DPR never below 1, capped at 2; never render the main pass to a smaller target — cut cost elsewhere.
- One sun: every rim, highlight and haze glow agrees with the eclipse direction.
- Near, middle, far in every hero frame; scale contrast (1.8 m fighters vs 300 m tower vs 700 m supertalls).
- Motion: the 0.25× test — no foot sliding, no popping, limbs never through bodies; idle never frozen; cloth/hair lag.
- `?hud=0` hides all UI; the camera never shakes.

**The check** (run after every change to a system; two fix rounds per system, then change approach):
```
python3 -m http.server 8765 --bind 127.0.0.1 &      # from bullies-royale/
node /home/user/starknightt/world-taste/skills/world-taste/scripts/world-check.mjs \
  --url http://127.0.0.1:8765/index.html --refs refs --out <scratch>/wc --size 852x393 --wait 60000
```
Read the printed report.md, then open contact-sheet.png and compare every shot with its references in
`refs/<camera>/` (observations in `refs/OBSERVATIONS.md`). Fixed cameras: hero, wide, ground, away, avenue,
motion (defined in src/main.js `installChecks`). The slop list in the skill's SKILL.md §5 applies to every shot.
