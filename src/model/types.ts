export type P = [number, number]

/** All lengths are metres. Plan x runs right and y runs down the sheet; in 3D that is x and z. Rotations are degrees clockwise. */
export type WallKind = 'solid' | 'glass' | 'low' | 'railing' | 'virtual'
export interface Wall { id: string; a: P; b: P; t: number; h?: number; kind: WallKind; left: string; right: string; leftColor?: string; rightColor?: string }

export interface Dressing { kind: 'none' | 'curtain' | 'sheer' | 'roman' | 'roller' | 'venetian' | 'shutters'; open: number; color: string }
/** `at` is the distance of the centre from the wall's start. */
export interface Opening { id: string; wall: string; at: number; key: string; w: number; h: number; sill: number; flip?: boolean; mirror?: boolean; open: number; color?: string; dress?: Dressing; mark?: string }

export interface Item { id: string; key: string; x: number; y: number; rot: number; w: number; d: number; h: number; z: number; main?: string; alt?: string; mirror?: boolean; lock?: boolean; price?: number; label?: string }

export type RoomType = 'living' | 'dining' | 'livingdining' | 'bedroom' | 'master' | 'kids' | 'kitchen' | 'bath' | 'toilet' | 'study' | 'pooja' | 'store' | 'utility' | 'passage' | 'foyer' | 'balcony' | 'terrace' | 'garage' | 'dressing' | 'stairs' | 'lift' | 'office' | 'meeting' | 'reception' | 'pantry' | 'cafe' | 'restaurant' | 'commercialkitchen' | 'retail' | 'clinic' | 'ward' | 'gym' | 'classroom' | 'hotel' | 'warehouse' | 'room'
/** A name tag dropped inside an enclosed area; the outline itself is worked out from the walls. */
export interface RoomTag { id: string; at: P; name: string; type: RoomType; floor: string; ceiling: string }

export interface Zone { id: string; pts: P[]; name: string; finish: string; z: number; height: number }
export interface Dim { id: string; a: P; b: P; off: number }
export interface Note { id: string; at: P; text: string; size: number }
export interface Underlay { src: string; x: number; y: number; w: number; ratio: number; opacity: number }

export interface Level { id: string; name: string; height: number; walls: Wall[]; openings: Opening[]; rooms: RoomTag[]; items: Item[]; zones: Zone[]; dims: Dim[]; notes: Note[]; underlay?: Underlay }
export type Units = 'm' | 'ft'
export type Currency = 'INR' | 'USD' | 'EUR'
export interface Doc { v: 1; id: string; name: string; client: string; units: Units; currency: Currency; north: number; lat: number; ground: string; brand: string; levels: Level[]; rates: Record<string, number> }

export type SelKind = 'item' | 'wall' | 'opening' | 'room' | 'zone' | 'dim' | 'note'
export interface Sel { kind: SelKind; id: string }
export type Tool = 'select' | 'pan' | 'wall' | 'room' | 'zone' | 'opening' | 'item' | 'dim' | 'note' | 'paint' | 'split' | 'calibrate'
export type View = 'plan' | 'split' | '3d' | 'walk'

export const uid = () => Math.random().toString(36).slice(2, 10)
export const mm = (v: number) => Math.round(v * 1000) / 1000
