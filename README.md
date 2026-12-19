# Night Shift: Roofline

### First-person Roofline

Roofline opens in first person. Click once to capture the mouse. Aim at a visible surface above you, then hold left or right to attach that hand. Nearby real geometry can help a near miss. Hold both for two independent lines; release either one to keep the other. **Q** and the touch web button are single-line fallbacks. Push **W** into a reachable wall to turn a swing into a climb; **E** is an optional deliberate grip. **S** releases an automatic grip, **Space** pushes off, and **W** over a clear lip mantles. **C** explicitly recenters; **V** switches views without changing aim. The optional Delivery Shift keeps its controls.

Run the local server for the detailed city. The six streamed building shapes use a compact simplified cut of the authored Midtown geometry and the same tiled materials; the streaming ring, draw budget and road/collision layout remain bounded. Generated streets reuse the Midtown asphalt, surface maps, and the same capped mirror pass. Distant blocks still use simplified geometry and distance haze. Explicit Lite mode still uses lightweight geometry. The original art GLBs remain unchanged; the detailed renderer aligns the resized visible roofs with the new collision heights at load time.


A single-player WebGL traversal playground: launch from an authored Midtown rooftop, swing from actual building ledges, and explore connected, deterministically streamed neighborhoods. The original Times Square delivery game is still available from the title and pause menus.

## Play

For the detailed Blender city on Windows, double-click **Play Roofline.cmd** with Node.js 18+ installed. It opens the full game on a free local port. Keep the launcher window open while playing. On any platform, **npm start** and **http://127.0.0.1:4173/** also work. Choose **Take to the roofs** or **Delivery shift**. The city switches to the detailed meshes once the assets load. Opening index.html directly shows these launch options instead of silently running Lite. Use its explicit Lite link or add ?lite if you want lightweight graphics. **classic.html** is the original 2D edition.

For local development with Node.js 18+:

```sh
npm test
npm start
```

Open **http://127.0.0.1:4173/**. No npm dependencies. Stop the server with Ctrl+C. It serves only explicit public game files on loopback.

## Three.js environment

The two compressed models in the game folder come from **Astra-Game-Art/Roofline Midtown**. Three.js places them at (414, 0, 462) with a scale of five. Buildings and streets share depth with the existing player, vehicle and swing line. A half-resolution mirrored camera supplies wet asphalt reflections. A quarter-resolution pass picks up bright signage for bloom. The original collision boxes and streaming system remain active. Rooftop equipment and sidewalk props have no individual colliders.

The checked-in bundle runs offline. To rebuild it, install the development tools locally and run the following from Astra-Game.

```sh
npm install --no-save --package-lock=false three@0.187.0 meshoptimizer@1.3.0 esbuild@0.28.2 gltfpack@1.3.0 sharp
# Optional asset rebuild with the sibling art sources
blender -b "../Astra-Game-Art/Roofline Midtown/Roofline.blend" -P "../Astra-Game-Art/Roofline Midtown/haven.py"
node tools/haven-pack.cjs
npx esbuild tools/atmosphere.js --bundle --minify --outfile=atmosphere3d.js
npx gltfpack -i "../Astra-Game-Art/Roofline Midtown/Haven/Buildings.glb" -o Buildings.glb -cc -kn -km -ke -vp 16 -vt 16
npx gltfpack -i "../Astra-Game-Art/Roofline Midtown/Haven/Streets.glb" -o Streets.glb -cc -kn -km -ke -vp 16 -vt 16
```

## Rooftop controls

- **WASD / arrows** move on foot or steer while airborne. **Space** jumps.
- Hold **left or right mouse** to launch toward the corresponding marker. Press the other button to catch a new edge. Release both to coast. **Q** also swings. **Z / X** shorten or extend the line.
- Move the mouse to look. If capture is unavailable, drag to look. **C** recenters, **R** resets to the roof, and **P** pauses.
- Touch layouts provide separate **JUMP** and hold **WEB** controls. Aim at a higher, unblocked façade or ledge; the web won't fire through another building or attach to the sky.
- A launch boost clears the parapet. The line takes up slack automatically. Strafe to override corner assistance.

## Optional delivery shift

1. Choose Delivery Shift from the title or pause menu to start on foot next to the sedan. Tap **E** at the driver's door to board.
2. Follow the gold marker to Idle Hour Arcade. Park, exit with **E**, walk to the marker and use **E** again. Return to the driver's door to load the sign.
3. Drive to Midtown Dispatch (`1`) or the Velvet Room (`2`). Park close, exit, and walk up to the marked handoff. The licensed destination pays 180 credits and +2 reputation; after hours pays 300 minus a 65-credit citation and costs 1 reputation. Repairs reduce either payout. All game credits are fictional.
4. Read the receipt, start another job, or free-roam. After free roam, press N or use the pause menu to take another shift. Progress is session-local.

| Input | On foot | In the sedan |
|---|---|---|
| WASD / arrows | Camera-relative walk + strafe | Throttle, brake/reverse and steer |
| Shift / Space | Shift to sprint | Space handbrake |
| Drag the scene | Orbit and look up/down | Orbit the chase view; it eases back while moving |
| C | Recenter | Recenter |
| E | Use a marker or board | Exit after stopping |
| 1 / 2 | Choose destination | Choose destination |
| R | Return to the recovered sedan | Recover to a street |
| P / Esc | Pause and resume | Pause and resume |

Touch controls appear on small and touch-oriented displays. Drag clear space in the view to orbit.

## Beyond Times Square

The Times Square core is fixed. Walk or drive out to load connected neighborhoods from a repeatable seed. Returning to the same coordinates restores the same lots and streets. Collision and recovery still work in the new neighborhoods. Outside the core, the minimap switches to a local view and shows the direction and distance to the job. Up to 25 generated blocks are active; only 36 are cached at a time. The generated blocks do not yet have their own missions.

The larger city reuses four CC0 [Poly Haven facade bays](https://polyhaven.com/a/modular_urban_apartments_facade) with lower-detail versions as they get farther away. Paving uses Poly Haven [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Asphalt 04](https://polyhaven.com/a/asphalt_04) and [Concrete Pavement 02](https://polyhaven.com/a/concrete_pavement_02). Worn paint follows the road grain. The browser shades colors, tangent-space normals and roughness in real time, while road collision stays level. The original core keeps its mirrored LED reflections, while new streets use less expensive damp-surface shading.

The editable art lives in the sibling `Astra-Game-Art` folder. The server loads both Blender exports for Midtown. Exterior districts use streamed modules. The haven folder includes 13 Poly Haven surface sets, screen panoramas, [Belfast Sunset](https://polyhaven.com/a/belfast_sunset_puresky) and a Blender road marking mask. All runtime assets are included.

## Rendering and limits

Moving camera, depth-tested 3D city, a textured skinned courier, and a textured sedan whose front steering and four rolling wheels are driven by the gameplay simulation. The unbranded sedan is adapted from the CC0 Tevy [Family Sedan](https://tevy.dev/models/family-sedan). The courier is based on the MIT-licensed Microsoft Rocketbox avatar; see LICENSE-ROCKETBOX.md. Broadway crosses Seventh Avenue on the diagonal; red seating steps, vertical signed facades, lane details and storefronts establish the district. The billboards show Poly Haven panoramas. Wetness is limited to pavement: emissive signs are mirrored about the road plane in one capped-size offscreen pass, then filtered and blended only onto irregular pavement patches. Localized color spill approximates diffuse bounce. This is not ray-traced lighting, dynamic multi-bounce GI, or a full mirror of the city. The prototype does not yet have traffic, bystanders, interiors, or a finished open world.

- `world3d.js`: authored Times Square footprint, street widths, spawn and mission coordinates.
- `engine3d.js`: deterministic on-foot walking, collisions, entry/exit and handoffs; shared `engine.js` handles driving and receipts.
- `city3d.js`, `actors3d.js`: procedural static district and dynamic models.
- `runtime3d.js`: WebGL renderer, perspective camera, localized reflection shading.
- `index.html`, `app3d.js`, `style3d.css`: HUD, menu, controls, minimap and classic fallback.
- `tests/`: deterministic controls-to-receipt tests for both editions plus physics checks.

## Working together

Use GitHub as the shared source of truth, not a chat connection between accounts. Keep one initial baseline on `main` when you're ready to share it, branch separately for rendering and gameplay, and review changes by PR. Avoid simultaneous work on `app3d.js`; coordinate any interfaces in the PR description. No engine installation is needed for both collaborators to play the same revision. See `docs/PLAN.md` for the original project roadmap and `docs/PLAYTEST.md` for classic-edition checks.

### High-speed catch assistance

Exact visible aim has first priority. While moving quickly in the air, a small forward region can also catch real neighboring wall geometry. Roofline ranks those choices using a brief movement prediction, then checks present line of sight, physical feasibility, and the same 13–230 unit reach. The short per-hand retry applies only while that input is held. It never attaches to empty sky, steers the camera, boosts momentum, or resets the other hand.

Research: [Insomniac's GDC traversal talk](https://www.gdcvault.com/play/1026084/Concrete-Jungle-Gym-Building-Traversal), [the PlayStation engineering interview](https://blog.playstation.com/2018/09/06/insomniac-interview-the-tech-behind-marvels-spider-man/), and [the Spider-Man 2 steering-assist description](https://support.insomniac.games/hc/en-us/articles/46730041467027-What-Accessibility-options-does-Marvel-s-Spider-Man-2-feature). The targeting, timings and rope code are original to Roofline.
