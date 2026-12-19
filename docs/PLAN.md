# Night Shift / design and production plan

## Pitch

A fictional port city after closing time. Earn trust or burn it through decisions on short driving jobs. The objective is to build a systemic urban sandbox, not duplicate another game's city, assets or characters. Scope realism to streets that connect, vehicles with weight, readable intersections and consequences that persist. Grow the city only after one block feels good.

## What exists now

One stylized isometric harbor district, a single coupe, a reversible driving model, collisions, damage, pickup and two deliveries, consequence receipts, a north-up locator, free drive and repeat shifts. It is a standalone browser prototype: **no pedestrians, open-world third-person walking, multiplayer, saved careers, simulated casino or impairment mechanic yet.** Both developers can collaborate in Git immediately; that is not the same as network multiplayer.

The initial contract, **The Last Sign**, tests the core proposition at low production cost. The player collects a sign at Idle Hour Arcade, then chooses steady licensed work at the Port Receiver or a more lucrative after-hours show at the Velvet Room. Make both options viable; do not default every player to the higher number. Cumulative reputation and repair deductions are foundations for later jobs, not a promise of content currently in the build.

## Next milestones, in order

1. **Tune the first five minutes.** Ask two independent players to complete both outcomes without spoken instructions. Note time to first pickup, missed turns, three collision hot spots, and whether the receipt changes the second player's choice. Fix the biggest friction point before adding map area.
2. **Give the district a routine.** Build sparse traffic with predictable yields and stopping distance. Add a second, distinct short job and a simple dispatch board; gate choices on reputation and show consequences before confirmation. Then add a versioned local save for career totals with a reset button.
3. **Expand player agency.** Prototype getting in/out of one vehicle and walking up to venues. Add a strictly fictional-credit game room only if it improves the loop; no real-money conversion, cashout, real-world gambling service, or odds-based purchases. Any fictional reckless-driving story event should have legible consequences and a safe alternate option.
4. **Choose the long-term renderer with evidence.** This foundation intentionally uses Canvas2D for instant browser launch. If realistic street-level 3D is the goal, prototype one street separately in WebGL with reusable meshes and a fixed draw budget. Compare load size, frame timings and accessibility against the 2D baseline before committing to a rewrite.
5. **Submission candidate.** Establish licenses, credits, quality settings, accessible input, save compatibility and a reproducible release. Verify the actual showcase format and guidelines when ready. No deployment, submission, or platform affiliation is implied.

## Collaboration: two accounts, one repo

- Each collaborator works under their own GitHub identity and with their own local clone and agent. Give the collaborator repository access through GitHub; do not share passwords, tokens or tool accounts.
- Founder A: **world simulation / driving / performance** (`engine.js`, driving tests; later renderer work with coordination). Founder B: **world / contracts / UI** (`world.js`, visual polish and contract UX).
- Use a tiny issue per slice with acceptance criteria, an explicit path owner and a note when the shape of shared data must change. Avoid two simultaneous edits to `app.js`, the same world block, or fixture data.
- After a baseline commit exists, both developers start from updated `main`: `git switch main`, `git pull --ff-only`, then `git switch -c feature/<short-name>`. With separate agent work on one machine, use one Git worktree per feature; otherwise use each developer’s ordinary clone.
- First PR example: **traffic / crossing safety** (one intersection, one car, no collisions with a stopped player). Second independent PR: **dispatch feedback** (clarity of receipt, two objective variants, mobile HUD). Agree on any new API before implementation.
- Run `npm test` and the manual checklist before opening a pull request. Have the other person playtest one change and review the changed files. Merge via GitHub only after agreement; then refresh both clones. No direct overwrites, force pushes, or secrets in commits.
- This build contains no remote backend. Never trust client totals for a later shared leaderboard; if you add one, design a separate server-side authority and privacy plan.

## Performance and scope

Use the fixed timestep as the simulation contract. Cache static city drawing where appropriate, cap device-pixel ratio, and cap work after a hidden tab resumes. Measure 60 FPS as a **target**, not a guarantee. Start with a named viewport, browser, GPU and route, record frame times, then compare builds along the same route. Avoid expensive dynamic lighting and giant asset packs until there is performance data to justify them.
