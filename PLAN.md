# Bloom — v1 Plan

> A habit tracker where every habit you complete grows one shared 3D island town.
> You never choose what gets built. You just show up, and the town grows.

Inspired by *Atomic Habits*: make it **obvious** (the town shows your consistency at a glance), **attractive** (a cozy, colorful toy town), **easy** (one tap per habit), and **satisfying** (a building pops up every time).

---

## 1. What v1 includes

| Feature | What it does |
|---|---|
| **Habits** | Create, edit and archive habits. One tap marks a habit done for today. |
| **The town** | A 3D island in calm water. Every check-off adds one building piece. |
| **Growth moment** | On check-off, the camera drifts to the new spot and a building pops up with a small bounce. |
| **Streak upgrades** | Consistent habits build taller instead of wider (see §4). |
| **Day and night** | The sky follows your real clock. At night, windows light up for habits done today. |
| **Town stages** | A title that grows with the town: Islet → Hamlet → Village → Town → City. |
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
- The town stage title appears small at the top ("Hamlet · 42 buildings").
- Camera: drag to rotate around the island and pinch to zoom. No free camera.

**Habit sheet** (add or edit)
- **Name**: "Read"
- **Cue** (optional): "After I make coffee…" (habit stacking)
- **Tiny version** (optional): "Read 1 page" (the two-minute rule; still counts as done)
- Color and building style are **assigned automatically**, with nothing to pick.

Settings live behind one small icon: export/import data, and a list of archived habits.

---

## 4. How the town grows (the rules)

1. **One check-off = one piece.** A piece is either a new small building or one extra floor.
2. **Each habit has a color** (its walls) and **a building style** (its shape family: house, tower, hall, garden), both assigned automatically in rotation when the habit is created.
3. **Placement is automatic:** the next piece goes in the open spot nearest the town center, next to existing buildings. The island's land grows outward as needed.
4. **Streak upgrades:**
   - Streak under 7 days → a **new small building** on the ground.
   - Streak of 7+ days → an **extra floor** on that habit's most recent building, up to a height limit.
   - Streak of 30+ days → that building gets a **roof feature** (a spire, clock or flag).
5. **Missing days never destroys anything.**
   - Missed 1 day: no change (life happens).
   - Missed 2+ days in a row ("never miss twice"): that habit's buildings close their shutters and dim slightly, and they reopen on the next check-off.
6. **The same history always draws the same town.** Placement uses a fixed random seed, so the town is rebuilt from your log every time the app opens.

**Town stages** (by total pieces): Islet 0 · Hamlet 15 · Village 50 · Town 150 · City 400.

---

## 5. Data (stored on the phone)

Stored in `localStorage` under the key **`bloom.v1`**, separate from any older project.

```json
{
  "version": 1,
  "habits": [
    { "id": "h1", "name": "Read", "cue": "After I make coffee", "tiny": "Read 1 page",
      "color": 3, "style": "tower", "createdAt": "2026-12-14", "archived": false }
  ],
  "log": [
    { "habitId": "h1", "date": "2026-12-14" }
  ]
}
```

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
- A calm teal sea, soft light and gentle shadows.
- A few small signs of life: birds circling, a soft bob in the water.

---

## 8. Build order

1. **Skeleton:** Vite project, Pages deploy workflow, PWA manifest. A blank page is live on your phone.
2. **Habits:** add, edit and check off habits, saved to `bloom.v1`.
3. **Island:** a static 3D island, water, lighting and camera controls.
4. **Growth:** the town is drawn from the log using the placement and streak rules.
5. **Delight:** the pop-up animation, camera drift and day/night window lights.
6. **Polish:** town stages, export/import, offline support and icon.

Each step ends with something you can open on your phone.

---

## 9. Open questions

- **Habit schedules:** v1 assumes every habit is daily. Do you need "3× a week" habits in v1, or can that wait?
- **Undo:** allow un-checking today's habit (removes the piece that just appeared)? Recommended: yes, today only.
- **Start screen:** what does a brand-new user see, an empty sea or a single tiny dock waiting for the first habit?
