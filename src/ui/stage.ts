import type { Stage } from '../view/scene.ts'
/** The running 3D view, for toolbar buttons and exports. */
export const stage: { now: Stage | null } = { now: null }
