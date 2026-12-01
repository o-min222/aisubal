import { ARCHETYPE_COPY, type Archetype } from '@/lib/archetypes'

/**
 * A157: one cat per type — AI쓰발's own drawings in a warm sticker style (thick dark-brown outline, orange tabby,
 * cream muzzle, dot eyes, ω mouth, whiskers). Every cat shares the same head and build; the type shows through
 * its hoodie colour, its face, and one prop: lightbulb (Prototyper), hard hat + hammer (Builder), broom (Sweeper),
 * sprout + rising arrow (Grower), shield (Maintainer). No separate character names: the type name is the name.
 * Plain SVG primitives only (no transforms, filters or text) so the same markup renders in the app and in next/og;
 * the backdrop disc is an opaque light tint, so the outline reads on light and dark pages alike.
 */
const INK = '#3b2a22'
const FUR = '#f39a3d'
const STRIPE = '#d9772a'
const CREAM = '#fde8d0'
const PINK = '#f5b3aa'
const GOLD = '#ffc940'
const AMBER = '#f0a028'
const WOOD = '#c98a4b'
const STEEL = '#9aa1ab'
const LEAF = '#4caf6e'
const LINE = { stroke: INK, strokeWidth: 2.6, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }

/** the type colour mixed with white (opaque, so it is the same on any page background) */
function tint(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c * k + 255 * (1 - k))
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`
}

type Face = 'curious' | 'determined' | 'satisfied' | 'bright' | 'calm'
const FACE: Record<Archetype, Face> = { prototyper: 'curious', builder: 'determined', sweeper: 'satisfied', grower: 'bright', maintainer: 'calm' }

/** a stick with an outline: the ink line first, the colour on top */
const stick = (d: string, color: string, w: number) => (
  <g>
    <path d={d} fill="none" stroke={INK} strokeWidth={w + 2.6} strokeLinecap="round" />
    <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" />
  </g>
)
const paw = (cx: number, cy: number) => <circle cx={cx} cy={cy} r={5.6} fill={CREAM} {...LINE} />
/** a 4-point sparkle */
const spark = (x: number, y: number, r: number) => `M${x} ${y - r} Q${x + r * 0.22} ${y - r * 0.22} ${x + r} ${y} Q${x + r * 0.22} ${y + r * 0.22} ${x} ${y + r} Q${x - r * 0.22} ${y + r * 0.22} ${x - r} ${y} Q${x - r * 0.22} ${y - r * 0.22} ${x} ${y - r} Z`

function body(color: string) {
  return (
    <g>
      <path d="M28 120 Q28 86 60 83 Q92 86 92 120 Z" fill={color} {...LINE} />
      <path d="M50 86 Q60 97 70 86" fill={CREAM} {...LINE} />
    </g>
  )
}

function head() {
  return (
    <g>
      {/* ears */}
      <path d="M33 50 L35 21 Q36.5 17.5 40 19.5 L56 36 Z" fill={FUR} {...LINE} />
      <path d="M87 50 L85 21 Q83.5 17.5 80 19.5 L64 36 Z" fill={FUR} {...LINE} />
      <path d="M38.5 40 L39.5 26.5 L49.5 36 Z" fill={PINK} />
      <path d="M81.5 40 L80.5 26.5 L70.5 36 Z" fill={PINK} />
      {/* head */}
      <ellipse cx={60} cy={60} rx={31} ry={26} fill={FUR} {...LINE} />
      {/* tabby stripes */}
      <path d="M54 36.5 Q56.5 41 55 45.5 M60 35 L60 44 M66 36.5 Q63.5 41 65 45.5" fill="none" stroke={STRIPE} strokeWidth={3} strokeLinecap="round" />
      <path d="M30.5 57 L37.5 58.5 M31 63.5 L37 63" fill="none" stroke={STRIPE} strokeWidth={3} strokeLinecap="round" />
      <path d="M89.5 57 L82.5 58.5 M89 63.5 L83 63" fill="none" stroke={STRIPE} strokeWidth={3} strokeLinecap="round" />
      {/* muzzle */}
      <ellipse cx={60} cy={71} rx={14} ry={9} fill={CREAM} />
      {/* blush */}
      <ellipse cx={40} cy={69} rx={4.4} ry={2.6} fill={PINK} />
      <ellipse cx={80} cy={69} rx={4.4} ry={2.6} fill={PINK} />
      {/* whiskers */}
      <path d="M29 67 L19 65 M29 71.5 L19.5 73 M91 67 L101 65 M91 71.5 L100.5 73" fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      {/* nose + ω mouth */}
      <ellipse cx={60} cy={67.6} rx={2.3} ry={1.6} fill={INK} />
      <path d="M53.5 70.5 Q56.75 75 60 70.5 Q63.25 75 66.5 70.5" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  )
}

function eyes(face: Face) {
  const dot = (x: number, y: number, r: number) => (
    <g>
      <circle cx={x} cy={y} r={r} fill={INK} />
      <circle cx={x + r * 0.35} cy={y - r * 0.4} r={r * 0.36} fill="#fff" />
    </g>
  )
  switch (face) {
    case 'curious': // wide eyes, brows up
      return (
        <g>
          {dot(47, 59, 5.3)}
          {dot(73, 59, 5.3)}
          <path d="M41 49 Q46 46 51 48.5 M79 49 Q74 46 69 48.5" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        </g>
      )
    case 'determined': // the ready-to-build look: brows angled in
      return (
        <g>
          {dot(47, 60, 4.4)}
          {dot(73, 60, 4.4)}
          <path d="M40 50.5 L51 54 M80 50.5 L69 54" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
        </g>
      )
    case 'satisfied': // ^ ^ happy closed eyes
      return <path d="M42 61 Q47 54.5 52 61 M68 61 Q73 54.5 78 61" fill="none" stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
    case 'bright': // sparkly eyes looking up
      return (
        <g>
          {dot(47, 58, 5.1)}
          {dot(73, 58, 5.1)}
          <circle cx={45.4} cy={60.2} r={1.1} fill="#fff" />
          <circle cx={71.4} cy={60.2} r={1.1} fill="#fff" />
        </g>
      )
    case 'calm': // relaxed, half-closed
      return (
        <g>
          <path d="M42 58.5 Q47 63 52 58.5 M68 58.5 Q73 63 78 58.5" fill="none" stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
          <path d="M42 53 L51 53.5 M78 53 L69 53.5" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
        </g>
      )
  }
}

/** props drawn behind the head (props that sit on top are in front()) */
function behind(type: Archetype) {
  switch (type) {
    case 'prototyper':
      return (
        <g>
          <circle cx={96} cy={24} r={11} fill={GOLD} {...LINE} />
          <rect x={90.5} y={33} width={11} height={7} rx={2.5} fill={STEEL} {...LINE} />
          <path d="M96 17 L96 24" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" />
          <path d="M80 12 L84 16 M112 12 L108 16 M114 30 L109 29" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
          <path d={spark(18, 30, 5.5)} fill={GOLD} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
        </g>
      )
    case 'grower':
      return (
        <g>
          <path d="M96 104 L96 72" fill="none" stroke={INK} strokeWidth={8.2} strokeLinecap="round" />
          <path d="M86 82 L96 68 L106 82" fill="none" stroke={INK} strokeWidth={8.2} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M96 104 L96 72" fill="none" stroke={LEAF} strokeWidth={5.6} strokeLinecap="round" />
          <path d="M86 82 L96 68 L106 82" fill="none" stroke={LEAF} strokeWidth={5.6} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )
    case 'sweeper':
      return (
        <g>
          <path d={spark(98, 30, 7)} fill={GOLD} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
          <path d={spark(108, 50, 4.2)} fill={GOLD} stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          <path d={spark(88, 16, 3.6)} fill={GOLD} stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />
        </g>
      )
    default:
      return null
  }
}

function front(type: Archetype, color: string) {
  switch (type) {
    case 'prototyper': // thinking paw at the chin, like an idea just landed
      return paw(70, 85)
    case 'builder':
      return (
        <g>
          <path d="M37 45 Q37 23 60 23 Q83 23 83 45 Z" fill={GOLD} {...LINE} />
          <path d="M55 24 L55 44 M65 24 L65 44" stroke={AMBER} strokeWidth={3} strokeLinecap="round" />
          <rect x={30} y={42} width={60} height={7.5} rx={3.75} fill={AMBER} {...LINE} />
          {stick('M90 106 L103 78', WOOD, 5)}
          <path d="M94 70 L113 78 L109 87 L90 79 Z" fill={STEEL} {...LINE} />
          {paw(93, 99)}
        </g>
      )
    case 'sweeper': // broom in front, mid-sweep
      return (
        <g>
          {stick('M12 34 L27 92', WOOD, 5)}
          <path d="M14 90 L38 86 L42 108 L17 111 Z" fill={GOLD} {...LINE} />
          <path d="M23 92 L25 108 M31 90 L33 107" stroke={AMBER} strokeWidth={2.2} strokeLinecap="round" />
          {paw(22, 74)}
        </g>
      )
    case 'grower':
      return (
        <g>
          <path d="M60 36 Q61 28 60 21" fill="none" stroke={INK} strokeWidth={5.6} strokeLinecap="round" />
          <path d="M60 36 Q61 28 60 21" fill="none" stroke={LEAF} strokeWidth={3} strokeLinecap="round" />
          <path d="M60 27 Q48 14 38 21 Q47 33 60 27 Z" fill={LEAF} {...LINE} />
          <path d="M60 22 Q71 7 85 14 Q76 29 60 22 Z" fill={LEAF} {...LINE} />
          {paw(88, 100)}
        </g>
      )
    case 'maintainer':
      return (
        <g>
          <path d="M40 84 L58 89 L58 99 Q58 111 40 118 Q22 111 22 99 L22 89 Z" fill="#fff" {...LINE} />
          <path d="M31 100 L38 107 L50 93" fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
          {paw(55, 101)}
        </g>
      )
  }
}

/** the cat as an <svg> (decorative unless a title is given). next/og (satori) takes only intrinsic elements
 *  inside <svg>, so the parts are <g> groups returned by plain functions, never components or fragments. */
export function Mascot({ type, size = 96, title, backdrop = true }: { type: Archetype; size?: number; title?: string; backdrop?: boolean }) {
  const color = ARCHETYPE_COPY[type].color
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {backdrop && <circle cx={60} cy={62} r={56} fill={tint(color, 0.16)} />}
      {behind(type)}
      {body(color)}
      {head()}
      {eyes(FACE[type])}
      {front(type, color)}
    </svg>
  )
}
