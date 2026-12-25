/** Self-check: every starting plan must be a usable building, and the drawing maths must hold. Run with `npm run check`. */
import assert from 'node:assert/strict'
import { checkLevel } from '../src/model/checks.ts'
import { escapeRoutes } from '../src/model/escape.ts'
import { planDxf } from '../src/export/files.ts'
import { roomsOf } from '../src/model/geom.ts'
import { rectWalls, parseLen } from '../src/model/commands.ts'
import { takeOff } from '../src/model/quantities.ts'
import { newLevel, parseDoc } from '../src/model/store.ts'
import { TEMPLATES, TOWERS, buildTemplate, tower } from '../src/model/templates.ts'

const box = { ...newLevel('t') }; box.walls = rectWalls([0, 0], [5.12, 4.12], 0.12, 'solid')
assert.equal(roomsOf(box).rooms.length, 1); assert.ok(Math.abs(roomsOf(box).rooms[0].area - 20) < 0.01, 'a 5 by 4 room is 20 m²')
assert.equal(parseLen('350cm', 'm'), 3.5); assert.ok(Math.abs(parseLen('12\'6"', 'm')! - 3.81) < 1e-3)

for (const d of [...TEMPLATES.map((t) => buildTemplate(t)), ...TOWERS.map((t) => tower(t))]) {
  for (const l of new Set([d.levels[0], d.levels.at(-1)!])) {
    const bad = checkLevel(d, l).filter((c) => c.tone === 'bad').map((c) => c.text); assert.deepEqual(bad, [], `${d.name}, ${l.name}`)
    assert.ok(roomsOf(l).rooms.every((r) => r.tag), `${d.name}: every room is named`); assert.ok(escapeRoutes(l, l === d.levels[0]).routes.every((r) => r.length !== null), `${d.name}: every room has a way out`)
  }
  assert.ok(takeOff(d).total > 0, d.name); assert.deepEqual(parseDoc(JSON.stringify(d)), JSON.parse(JSON.stringify(d)), `${d.name} survives save and open`); assert.ok(planDxf(d.levels[0], { units: 'm', dims: true, labels: true, items: true, colour: false }).includes('EOF'))
}
console.log('All checks passed.')
