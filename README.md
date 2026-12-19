# Night Shift: Port Mercer

A playable, single-player browser foundation for **Astra-Game**. Drive a borrowed coupe through a rainy harbor district, collect one neon sign and choose who gets it. Take the licensed receiver’s payout, or take the venue’s after-hours offer and accept the citation and loss of reputation. Every credit is fictional.

## Play

**Double-click `index.html`** in the project folder. The game uses ordinary scripts, so you do not need a web server, account, installer, API key or internet connection after cloning. Click **Clock in**. This is a playable original slice, not a finished 3D open-world game.

For local development with Node 18+:

```sh
npm test
npm start
```

Open **http://127.0.0.1:4173/**. No `npm install` is required. To change ports, use `node tools/serve.cjs 4174`. Stop the server with Ctrl+C. It binds to loopback and has a public-file allowlist; it is not intended as a production server.

## Your first shift

1. The coupe starts on Lamp Street pointing east. Follow the **gold arcade marker** on the north-up minimap, brake near Idle Hour Arcade and press **E** to load the sign.
2. Press **1** for the Port Receiver or **2** for the Velvet Room. You can change the target en route. The destination where you actually stop and hand over the sign determines the receipt.
3. A licensed delivery pays **180 CR, +2 rep**. After hours pays **300 CR minus a 65 CR citation, −1 rep**. Either route deducts vehicle repairs; a clean handoff pays more.
4. At the receipt, choose **New shift** or **Free drive**. The next contract starts fresh; your shift totals persist in this session only. Reload to reset.

| Input | Action |
|---|---|
| W / Up | Accelerate |
| S / Down | Brake; continue holding after stopping to reverse |
| A/D or Left/Right | Steer; reverse changes steering direction naturally |
| Space | Handbrake |
| E | Interact at the marked stop; in free drive accept a new shift |
| 1 / 2 | Set the delivery navigation marker |
| R | Recover to the closest street without clearing the job |
| Esc / P | Pause and resume |

Touch devices show steering, accelerator, brake and use buttons. Use two fingers to steer and accelerate. Switching away pauses the simulation.

## Project layout

| File | Owner boundary / purpose |
|---|---|
| `world.js` | District coordinates, roads, buildings, stops and spawn |
| `engine.js` | Fixed-step vehicle motion, collisions, contracts, payouts, reputation |
| `art.js` | Isometric city / vehicle renderer; no gameplay authority |
| `index.html`, `style.css` | Responsive dispatch HUD, menus, receipt, touch controls |
| `app.js` | Browser loop, controls, menu flow and minimap |
| `tests/engine.test.cjs` | Deterministic simulation and contract checks |
| `tools/serve.cjs` | Dependency-free, local-only development server |
| `docs/PLAN.md` | Roadmap, next milestones and collaboration workflow |
| `docs/PLAYTEST.md` | Short repeatable hands-on verification |

The game uses local, procedurally drawn artwork and system fonts. No outside assets, analytics, external calls or licensed brand art are required. No payment systems or real-world wagers.

## Two-person GitHub setup

This repository was empty when cloned. **Creating the starter files does not upload them.** The initial baseline is committed locally on `main`. To share it, first verify the remote is still empty with `git ls-remote --heads origin`. If empty and both collaborators agree, the owner can run `git push -u origin main`. If any branch is already present, fetch and compare its history before proceeding; never force-push over the other developer’s work. After the baseline is pushed, the second developer can clone (or pull). Use two branches or worktrees, not a shared live working folder. See `docs/PLAN.md` for suggested file ownership and the first two small PRs.
