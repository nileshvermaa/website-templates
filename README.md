# Website assets

Realistic, interactive 3D assets that run in real time on the visitor's GPU (Three.js, custom shaders). Each one is a single HTML tag.

- `<cosmos-scene>`: Earth, Moon and solar system backgrounds
- `<car-scene>`: Lamborghini Aventador, Ferrari 488 GTB, Aston Martin One-77
- `<asset-3d>`: watch, diamond, black hole, liquid metal, jet engine, data centre, processor, camera lens, turntable, ocean

Live: https://nileshvermaa.github.io/website-templates/3d-assets/

## Adding an asset to the series

1. Put its page, script and a 1280x720 poster in `dist/`.
2. Add one entry to `dist/catalog.json`. The gallery page and the "3D Assets" section of the portfolio both read that file, so it appears in both.
3. Push this branch, then run **Deploy to GitHub Pages** in the Actions tab with the branch name `3d-assets`.

Once a site uses these files, keep `car.js`, `cosmos.js`, `asset.js`, `catalog.json` and the asset folders at the same addresses.

# Space scenes

## Use it on a site

Copy the `dist/cosmos.js` file and the `dist/textures/` folder to the site, side by side. Then:

```html
<script type="module" src="/cosmos/cosmos.js"></script>

<section style="position:relative; height:100vh">
  <cosmos-scene scene="sunrise" style="position:absolute; inset:0"></cosmos-scene>
  <h1 style="position:relative">Your headline</h1>
</section>
```

It fills whatever size you give it. Opening the HTML file by double-click will not work; it needs a web server.

- **React, Next.js, Vue:** put `cosmos.js` and `textures/` in `public/cosmos/`, load the script tag above, and use the tag in your markup.
- **Framer, Webflow, WordPress, Wix:** host the `dist` folder anywhere and use an iframe: `<iframe src="https://your-host/embed.html?scene=dawn&speed=2" style="border:0;width:100%;height:100%"></iframe>`
- **Textures on another domain:** set `assets="https://cdn.example.com/textures/"`. That domain must allow cross-origin requests (CORS).

## Settings

| Attribute | Meaning |
|---|---|
| `scene` | `sunrise`, `globe`, `horizon`, `pacific`, `dawn`, `moon`, `earthrise`, `solar-system` |
| `x`, `y` | Centre of the body, 0 to 1 from the top left. Can go past 1 to push it off the edge |
| `size` | Diameter relative to the shorter side. `1` touches both edges. For `solar-system` it is zoom |
| `speed` | Rotation speed. `1` is the default, `0` stops rotation |
| `interactive` | Lets visitors drag to rotate |
| `quality` | `low`, `medium`, `high` (2K, 4K, 8K maps). Left out, it is chosen from the size on screen and the device |
| `assets` | Folder holding the textures, if not next to `cosmos.js` |

Events: `ready` (visible), `sharp` (final textures in), `error`, `unsupported` (no WebGL; the element's CSS background shows instead).

It pauses when off screen or in a hidden tab, shows a still image to visitors who prefer reduced motion, and lowers its resolution if the GPU cannot keep up.

New looks: add an entry to `SCENES` in `src/cosmos.js`, then run `npm run build`.

# Cars

Copy `dist/car.js` and the `dist/cars/` folder to the site, side by side. Then:

```html
<script type="module" src="/assets/car.js"></script>

<car-scene car="488gtb" stage="none" interactive style="height:70vh"></car-scene>
```

`stage="none"` has a transparent background, so the car, its shadow and its reflection sit directly on your own page.

| Attribute | Meaning |
|---|---|
| `car` | `aventador`, `488gtb`, `one77` |
| `on` | Lights and engine: lamps flick on, light falls on the floor, the body shivers at idle. Remove it to switch off |
| `drive` | Wheels turn, the road and studio lights rush past. Removing it brakes, with brake lights |
| `doors` | Opens the scissor doors (Aventador only) |
| `color` | Any CSS colour for the paint. Fades from the old one |
| `view` | `hero`, `front`, `side`, `rear`, `top`, `wheel`. The camera glides between them |
| `stage` | `studio` (dark), `white`, `none` (transparent) |
| `x`, `y`, `size` | Position (0 to 1) and zoom |
| `spin` | Turntable speed in degrees per second. Left out, the car stands still |
| `interactive` | Drag to look around. Tap the body for `on`, a wheel for `drive`, an Aventador door for `doors` |
| `assets` | Folder holding the `.glb` files, if not next to `car.js` |

Change them any time from your own buttons: `car.toggleAttribute('on')`, `car.setAttribute('view', 'rear')`. Events: `ready`, `change` (after a tap), `error`, `unsupported`.

It pauses off screen, respects reduced motion and lowers its resolution on slow GPUs, like the space scenes. Iframe version: `embed.html?car=one77&view=rear&on&interactive`.

# Objects and scenes

One file, no models or textures to host: everything is built in code. Copy `dist/asset.js` to the site, then:

```html
<script type="module" src="/assets/asset.js"></script>

<asset-3d piece="turbofan" run open interactive style="height:70vh"></asset-3d>
```

| `piece` | Switches | Views besides `hero` |
|---|---|---|
| `watch` (shows the visitor's local time) | `explode`, `glow` | `close` |
| `diamond` | `fire`, `turn` | `close` |
| `black-hole` | `feed`, `tilt` | `close` |
| `liquid-metal` | `wild`, `gold` | `close` |
| `turbofan` | `run`, `open` | `front`, `core` |
| `servers` | `on`, `door` | `close` |
| `processor` | `on`, `open` | `close` |
| `lens` | `stop`, `explode` | `front` |
| `turntable` | `play`, `lamp` | `close` |
| `ocean` | `night`, `storm` | `low` |

`view`, `stage`, `x`, `y`, `size`, `spin`, `interactive`, the events and the pausing work as they do for cars. `color` sets the gem, paint or light colour of `diamond`, `turbofan`, `liquid-metal`, `servers`, `processor` and `turntable`. `black-hole` and `ocean` fill the frame, so `stage` does nothing there. Tapping a part switches what it belongs to. Iframe version: `embed.html?piece=watch&explode&interactive`.

New piece: add a file to `src/pieces/`, list it in `src/asset.js`, then run `npm run build`.

## Commands

- `npm start` builds and serves the demos at http://localhost:5180
- `npm run bake:cars` rebuilds `dist/cars` from the original models in `source/cars` (about a minute per car). The originals are too big for git: download them from the links under Credits
- `python source/bake_textures.py` rebuilds `dist/textures` from the originals in `source/textures` (needs Pillow and NumPy)

## Credits (keep these when you publish)

Planet, Moon, Sun and star textures: [Solar System Scope](https://www.solarsystemscope.com/textures/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified. **This licence requires a visible credit**, for example in the site footer or an about page.
Lunar elevation: NASA's Scientific Visualization Studio. Earth relief map: three.js examples. Three.js: MIT licence.

Car models, all [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified (**visible credit required**):
- [Lamborghini Aventador LP 700-4](https://sketchfab.com/3d-models/free-lamborghini-aventador-lp-700-4-df69d51ba10146f79c8c765810ca2132) by SDC PERFORMANCE
- [Ferrari 488 GTB](https://sketchfab.com/3d-models/black-ferrari-488-gtb-e4d3246a89274efb9bb59068cad033f7) by RodyYassen
- [Aston Martin One-77](https://sketchfab.com/3d-models/car-aston-martin-2-0f1fa6986d014857a2744c1b572f6904) by tejou

The licences cover the 3D files only. Car names, badges and designs belong to their makers: do not suggest that Lamborghini, Ferrari or Aston Martin endorse a site, and get advice or permission before using them in commercial advertising.
