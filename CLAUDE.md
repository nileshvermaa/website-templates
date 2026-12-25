# CLAUDE.md - `commercial-space-planner` branch

**Plot Studio**: an architectural space planner (homes, offices, shops, towers) in React 19, TypeScript, Vite and Three.js. No backend.

## Commands

`npm run dev`, `npm run build`, `npm run lint`, `npm run check` (self-check of every template, geometry, escape routes, save format).

## How it fits together

One model, `Doc` > `Level` > walls, openings, rooms, items, zones, dims, notes (`src/model/types.ts`), feeds every view and export. Metres; plan x is right and y is down, which are three.js x and z. Rotation is in degrees, clockwise. An item's back is -y and its front +y.

| Path | Role |
| --- | --- |
| `src/model/store.ts` | State, undo, autosave, file format check (`parseDoc`) |
| `src/model/geom.ts` | Wall joins, room detection, areas |
| `src/model/library.ts`, `openings.ts`, `finishes.ts` | Elements, doors and windows, materials and styles |
| `src/model/templates.ts`, `furnish.ts` | Starting plans, tower generator, automatic furnishing |
| `src/model/commands.ts`, `snap.ts` | Editing operations and snapping |
| `src/model/checks.ts`, `escape.ts`, `quantities.ts` | Design checks, ways out, schedules and budget |
| `src/view/PlanView.tsx` | SVG plan editor |
| `src/view/scene.ts`, `build.ts` | 3D stage and mesh building |
| `src/export/` | PDF, DXF, SVG, CSV, share link |
| `src/ui/` | Editor shell, library, inspector, panels, start screen |

## Rules worth knowing

- Selectors passed to `use()` must return something already held in state, never a new object.
- Pointer position lives outside the main state (`setCursor`) so moving the mouse does not redraw the 3D view.
- To add an element, add one `E(...)` line in `library.ts`: name, size, price and a function that returns its parts. Plan symbol, thumbnail, 3D model, budget and export follow from it.
- To add a plan, add an entry to `TEMPLATES`, then run `npm run check`. It fails if a room has no door or no way out.
- `base: './'` is required: GitHub Pages serves this from `/website-templates/commercial-space-planner/`.
- `public/hero.jpg` is a render of the 3 BHK template.
