# Plot Studio

An architectural space planner that runs in the browser. Draw a floor plan to true dimensions, furnish it, see it in 3D as you work, and walk through it.

**Live:** https://nileshvermaa.github.io/website-templates/commercial-space-planner/

![A 3 BHK flat shown as an open 3D model](public/hero.jpg)

## What it does

- **Start from something.** Flats from studio to 4 BHK, a villa, a bungalow, offices, cafés, shops, a clinic, a gym, a school, a warehouse, and towers. Stretch or mirror a plan before you open it, trace over a photo of an existing plan, or begin with an empty sheet.
- **Draw.** Walls, rooms, floor areas, dimensions and notes. Snap to walls and neighbours, or type an exact length while drawing (`3.5`, `350cm`, `12'6"`).
- **Edit in plan or in 3D.** Both views are the same model, so a change in one shows in the other. Nudge by 1 mm, 1 cm or 10 cm, or type positions and clear distances.
- **Choose.** More than 250 elements: furniture, kitchens, baths, office, retail, plants, lighting, stairs, roofs, cars. Every one can be resized and recoloured. Doors, windows, curtains and blinds, floor and wall finishes, and whole-project styles.
- **Stack floors.** Copy, reorder and set heights. View one floor or the whole building.
- **Look.** Sun by hour, month and latitude, section cut, standard elevations, walk mode.
- **Check.** Room sizes, daylight, door swings, overlaps, seating and escape distance. These are rules of thumb, not a building code.
- **Measure.** Room, door and window schedules, and a budget with rates you can change. The starting rates are rough guesses.
- **Take it with you.** PDF sheets to scale, DXF, SVG, PNG, GLB, CSV, a project file, or a link that contains the drawing. Projects are saved in the browser; nothing is uploaded.

## Run it

```sh
npm install
npm run dev
npm run check   # every starting plan is a usable building, and the maths holds
npm run lint
npm run build
```

React 19, TypeScript, Vite, Three.js and jsPDF. All models are generated in code, so there are no asset files to load.
