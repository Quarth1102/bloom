# Bloom — v1 Plan

> A habit tracker where every habit you complete grows one shared 3D town, from an empty plot to a city.
> You never choose what gets built. You just show up, and the town grows.

Inspired by *Atomic Habits*: make it **obvious** (the town shows your consistency at a glance), **attractive** (a cozy, colorful toy town), **easy** (one tap per habit), and **satisfying** (a building pops up every time).

---

## Status

All of v1 (§8 steps 1–6) is built and deployed, ready for hands-on testing before the art style is finalized.

## 1. What v1 includes

| Feature | What it does |
|---|---|
| **Habits** | Create, edit and archive habits. One tap marks a habit done for today. |
| **The town** | A plot of land floating on a white background. Every check-off adds one building piece. |
| **Growth moment** | On check-off, the camera drifts to the new spot and a building pops up with a small bounce. |
| **Streak upgrades** | Consistent habits build taller instead of wider (see §4). |
| **Day and night** | The sky follows your real clock. At night, windows light up for habits done today. |
| **Town stages** | A title that grows with the town: Plot → Hamlet → Village → Town → City → Metropolis. |
| **Backup** | Export or import your data as a file, so nothing is ever lost. |
| **Phone app** | Installable from the browser to the home screen (PWA) and works offline. |

## 2. What waits for v2 (on purpose)

- **Goals as landmarks:** a big building under scaffolding that related habits slowly finish.
- **To-dos as details:** finishing one adds a bench, lamp or tree.
- **Surprise events:** fireworks, a hot-air balloon, a festival.
- **Citizens:** tiny people walking the streets, one per rep.
- Reminders and notifications.

v1 proves the core loop: **tap → town grows → feels good**. Everything else gets added only if the core is fun.

---

## 3. Screens (only two)

**Main screen**
- The 3D town fills the screen.
- A bottom drawer shows **today's habits** as large tap targets. It's half-open by default and can be pulled up for the full list.
  - Only habits active today are shown. Weekly habits show while their week is still open.
  - Repeating habits show progress, like `2 / 3 this week` with a small ring, and each tap adds one log.
  - Once a cycle's target is met, the habit is marked done for that cycle (extra taps still log but don't count again).
- The town stage title appears small at the top ("Hamlet · 42 buildings").
- Camera: drag to rotate around the town and pinch to zoom. No free camera.

**Habit sheet** (add or edit)
- **Name**: "Read"
- **Cue** (optional): "After I make coffee…" (habit stacking)
- **Tiny version** (optional): "Read 1 page" (the two-minute rule; still counts as done)
- **Cycle**: `Daily` or `Weekly` (two-button toggle)
- **Active days**: seven round buttons, `S M T W T F S`, all on by default. Tap to turn a day off.
  - Daily habit: only active days count toward the penalty system. Off days are skipped, never missed.
  - Weekly habit: logs only count on active days (for example, "gym, weekdays only").
- **Repeat** toggle: off means one log completes the cycle. On reveals a stepper: **"[ 3 ] logs per cycle"** (1–20).
  - Examples: "Water: 8 per day", "Gym: 3 per week", "Read: 7 per week".
- Color and building style are **assigned automatically**, with nothing to pick.

Settings live behind one small icon: export/import data, and a list of archived habits.

---

## 4. How the town grows (the rules)

1. **One log = one piece.** Every tap does something visible:
   - A **log that doesn't finish the cycle** adds a small detail next to that habit's newest building (a lamp, flower box, tree or bench).
   - The **log that completes the cycle** adds the real piece: a new small building or one extra floor.
   - This stops an "8 glasses of water" habit from out-building everything else, while every tap still counts.
2. **Each habit has a color** (its walls) and **a building style** (its shape family: house, tower, hall, garden), both assigned automatically in rotation when the habit is created.
3. **Placement is automatic:** the next piece goes in the open spot nearest the town center, next to existing buildings. The plot grows outward in whole blocks as needed.
4. **Streaks count completed cycles in a row.** Off days are skipped, so a weekday-only habit can keep a streak across weekends.
   - Daily habits: under 7 → a **new small building**; 7+ → an **extra floor** on that habit's newest building (up to a height limit); 30+ → a **roof feature** (spire, clock or flag).
   - Weekly habits: under 2 → new building; 2+ weeks → extra floor; 6+ weeks → roof feature.
5. **The penalty system (missing never destroys anything).**
   - A cycle is **missed** when it ends without reaching its target: an active day ends for daily habits; the week (Sunday–Saturday) ends for weekly habits.
   - Missed 1 cycle: no change (life happens).
   - Missed 2+ cycles in a row ("never miss twice"): that habit's buildings close their shutters and dim slightly. They reopen on the next completed cycle.
   - Off days and archived habits never count as missed.
6. **The same history always draws the same town.** Placement uses a fixed random seed, so the town is rebuilt from your log every time the app opens.

**Town stages** (by total pieces): Plot 0 · Hamlet 15 · Village 50 · Town 150 · City 400 · Metropolis 1000.

**Streets:** paving-stone paths in a hamlet; from Village on, asphalt roads with sidewalks, lane dashes and intersections.

**Landmarks (automatic):** school (20), fountain plaza (40), market (65), hospital (100), library (135), fire station (175), town hall (230), stadium (300), museum (420), central park (560), arena (750); a park, pond or playground every 12 completions in between.

**Life:** people walk the sidewalks (more as population grows); cars from Town, buses from City. The header shows population.

**Village → city:** as the town grows, buildings near the center modernize: cottages → flat-roofed townhouses (from Village) → glass high-rises (from Town). The outskirts stay smaller, like a real city.

---

## 5. Data (stored on the phone)

Stored in `localStorage` under the key **`bloom.v1`**, separate from any older project.

```json
{
  "version": 1,
  "habits": [
    { "id": "h1", "name": "Read", "cue": "After I make coffee", "tiny": "Read 1 page",
      "cycle": "daily", "days": [1, 2, 3, 4, 5], "target": 1,
      "color": 3, "style": "tower", "createdAt": "2026-12-14", "archived": false },
    { "id": "h2", "name": "Gym", "cycle": "weekly", "days": [0, 1, 2, 3, 4, 5, 6], "target": 3,
      "color": 5, "style": "hall", "createdAt": "2026-12-14", "archived": false }
  ],
  "log": [
    { "habitId": "h1", "at": "2026-12-14T08:05" },
    { "habitId": "h2", "at": "2026-12-14T18:30" }
  ]
}
```

`days` uses 0 = Sunday … 6 = Saturday. `target` is logs per cycle (1 when Repeat is off). Each tap is its own log entry, with a timestamp, so repeats are simply several entries in the same cycle.

Only **what you did and when** is saved. The town is never stored, only redrawn, which keeps saves tiny and impossible to corrupt.

---

## 6. Tech

- **Three.js** for the 3D town. Every building is generated in code from simple shapes (no model files).
- **Vite** with plain JavaScript (no framework) to keep things simple.
- **PWA:** a manifest and icon so it can be added to the home screen, plus a service worker for offline use.
- **Deploy:** a GitHub Actions workflow builds the app and publishes it to **GitHub Pages** on every push to `main`.

**Phone performance rules**
- Redraw only when something changes (touch, check-off, animation), not continuously, to save battery.
- Merge buildings into a few combined meshes so large towns stay smooth.
- Soft shadows and a simple water surface; no heavy effects.

---

## 7. Art direction

Playful, bubbly, toy-like, and Bloom's own look:
- Chunky shapes with slightly rounded edges.
- Soft pastel walls with warm terracotta or coral roofs.
- A clean white background; the town sits on a floating plot of grass and layered soil with a soft shadow beneath.
- A few small signs of life: birds circling, a soft bob in the water.

---

## 8. Build order

1. **Skeleton:** Vite project, Pages deploy workflow, PWA manifest. A blank page is live on your phone.
2. **Habits:** add, edit and check off habits, saved to `bloom.v1`.
3. **Plot:** a static 3D plot, lighting and camera controls.
4. **Growth:** the town is drawn from the log using the placement and streak rules.
5. **Delight:** the pop-up animation, camera drift and day/night window lights.
6. **Polish:** town stages, export/import, offline support and icon.

Each step ends with something you can open on your phone.

---

## 9. Decided defaults

- **Undo:** un-checking is allowed for today only, and removes the piece that just appeared.
- **First launch:** a tiny dock in the water, waiting for the first habit.
- **Cycles:** daily and weekly in v1; monthly may come later.
- **Week start:** Sunday, matching the `S M T W T F S` buttons.
- **Partial logs:** add small details; the log that completes a cycle adds the building.

## Update: two pages, goals and to-dos

- Two pages with a floating tab bar: **Actions** (opens first) and **City**.
- Actions has three lists: Habits, Goals, To-dos.
- Difficulty decides how much an item builds: easy 1, medium 3, hard 5. Habits and to-dos both have it; each habit log stores its size, so changing difficulty only affects new buildings.
- Reaching a goal builds 10 buildings at once (taller, with a roof feature on the first).
- Finished items can be undone the same day only; after that they are part of the city.
- New buildings wait until you open the City, then grow in. The City tab shows a "+N" badge until then. The 3D view pauses while hidden.
