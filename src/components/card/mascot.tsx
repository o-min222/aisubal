import { msg } from '@/i18n/translate'
import { ARCHETYPE_COPY, type Archetype } from '@/lib/archetypes'

/**
 * A156: one mascot per type — AI쓰발's own originals, one flat set: the same rounded body in the type colour,
 * dot eyes, soft cheeks, a tinted backdrop disc, and one prop that shows the personality. Plain SVG primitives
 * only (no transforms, filters or text) so the same markup renders in the app (light/dark) and in next/og.
 * No hooks: safe for server components, client components and the OG renderer.
 */
export const MASCOT: Record<Archetype, { name: string; en: string; line: string }> = {
  prototyper: { name: msg('번뜩이'), en: 'Sparky', line: msg('생각나면 일단 만들어 보는 호기심 덩어리') },
  builder: { name: msg('뚝딱이'), en: 'Tinker', line: msg('맡기면 뚝딱, 진짜 제품으로 만들어 내요') },
  sweeper: { name: msg('싹싹이'), en: 'Swish', line: msg('필요 없는 건 싹, 가볍고 깔끔하게') },
  grower: { name: msg('쑥쑥이'), en: 'Sprout', line: msg('매일 조금씩, 위로 쑥쑥 키워 가요') },
  maintainer: { name: msg('든든이'), en: 'Steady', line: msg('커져도 끄떡없게 조용히 지켜요') },
}

const INK = '#1d1d1f'
const GOLD = '#ffc940'
const AMBER = '#f5a524'
const WOOD = '#c98a4b'
const STEEL = '#8d939c'
const LEAF = '#3fbf74'

function Face({ mood }: { mood: 'curious' | 'grin' | 'smile' | 'calm' }) {
  return (
    <g>
      {mood === 'calm' ? (
        <g>
          <path d="M44 66 Q49 62 54 66" fill="none" stroke={INK} strokeWidth={3.2} strokeLinecap="round" />
          <path d="M66 66 Q71 62 76 66" fill="none" stroke={INK} strokeWidth={3.2} strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <circle cx={49} cy={mood === 'curious' ? 64 : 66} r={4.6} fill={INK} />
          <circle cx={71} cy={mood === 'curious' ? 64 : 66} r={4.6} fill={INK} />
          <circle cx={50.6} cy={mood === 'curious' ? 62.2 : 64.4} r={1.5} fill="#fff" />
          <circle cx={72.6} cy={mood === 'curious' ? 62.2 : 64.4} r={1.5} fill="#fff" />
        </g>
      )}
      <ellipse cx={41} cy={76} rx={5.5} ry={3.2} fill="#fff" fillOpacity={0.35} />
      <ellipse cx={79} cy={76} rx={5.5} ry={3.2} fill="#fff" fillOpacity={0.35} />
      {mood === 'curious' && <ellipse cx={60} cy={78} rx={4} ry={4.8} fill={INK} />}
      {mood === 'grin' && <path d="M50 76 Q60 89 70 76 Z" fill={INK} />}
      {mood === 'smile' && <path d="M52 77 Q60 84 68 77" fill="none" stroke={INK} strokeWidth={3.2} strokeLinecap="round" />}
      {mood === 'calm' && <path d="M54 75 Q60 79 66 75" fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" />}
    </g>
  )
}

function Body({ color, top = 40 }: { color: string; top?: number }) {
  return (
    <g>
      <ellipse cx={47} cy={104} rx={8} ry={4} fill={color} />
      <ellipse cx={73} cy={104} rx={8} ry={4} fill={color} />
      <rect x={28} y={top} width={64} height={102 - top} rx={28} fill={color} />
    </g>
  )
}

/** a 4-point sparkle */
const spark = (x: number, y: number, r: number) => `M${x} ${y - r} Q${x + r * 0.22} ${y - r * 0.22} ${x + r} ${y} Q${x + r * 0.22} ${y + r * 0.22} ${x} ${y + r} Q${x - r * 0.22} ${y + r * 0.22} ${x - r} ${y} Q${x - r * 0.22} ${y - r * 0.22} ${x} ${y - r} Z`

function Prop({ type }: { type: Archetype }) {
  switch (type) {
    case 'prototyper':
      return (
        <g>
          <circle cx={60} cy={20} r={11} fill={GOLD} />
          <rect x={55} y={29} width={10} height={7} rx={2} fill={STEEL} />
          <path d={spark(84, 16, 6)} fill={GOLD} />
          <path d={spark(36, 24, 4.5)} fill={GOLD} />
          <path d="M60 13 L60 20" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" />
          <path d="M40 10 L44 14 M80 30 L84 32" stroke={GOLD} strokeWidth={3} strokeLinecap="round" />
        </g>
      )
    case 'builder':
      return (
        <g>
          <path d="M33 47 Q33 25 60 25 Q87 25 87 47 Z" fill={GOLD} />
          <rect x={25} y={44} width={70} height={8} rx={4} fill={AMBER} />
          <rect x={55} y={23} width={10} height={20} rx={4} fill={AMBER} />
          <path d="M92 92 L104 64" stroke={WOOD} strokeWidth={5.5} strokeLinecap="round" />
          <path d="M96 58 L113 66 L109 74 L92 66 Z" fill={STEEL} />
        </g>
      )
    case 'sweeper':
      return (
        <g>
          <path d="M14 42 L34 100" stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
          <path d="M22 96 L44 92 L48 110 L24 113 Z" fill={GOLD} />
          <path d="M30 97 L31 111 M38 95 L40 110" stroke={AMBER} strokeWidth={2.2} strokeLinecap="round" />
          <path d={spark(97, 34, 7)} fill={GOLD} />
          <path d={spark(106, 54, 4)} fill={GOLD} />
          <path d={spark(86, 20, 3.5)} fill={GOLD} />
        </g>
      )
    case 'grower':
      return (
        <g>
          <path d="M60 41 Q61 30 60 20" fill="none" stroke={LEAF} strokeWidth={4} strokeLinecap="round" />
          <path d="M60 28 Q47 14 36 22 Q46 35 60 28 Z" fill={LEAF} />
          <path d="M60 23 Q72 6 88 14 Q78 31 60 23 Z" fill={LEAF} />
          <path d="M101 74 L101 46" stroke={LEAF} strokeWidth={4.5} strokeLinecap="round" />
          <path d="M92 54 L101 42 L110 54" fill="none" stroke={LEAF} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )
    case 'maintainer':
      return (
        <g>
          <path d="M60 80 L80 86 L80 96 Q80 109 60 116 Q40 109 40 96 L40 86 Z" fill="#fff" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <path d="M51 97 L58 104 L70 90" fill="none" stroke={LEAF} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M90 62 L103 40" stroke={STEEL} strokeWidth={6} strokeLinecap="round" />
          <path d="M99.5 33.5 A9 9 0 1 0 111.5 39.5" fill="none" stroke={STEEL} strokeWidth={6} strokeLinecap="round" />
        </g>
      )
  }
}

const MOOD: Record<Archetype, 'curious' | 'grin' | 'smile' | 'calm'> = {
  prototyper: 'curious', builder: 'grin', sweeper: 'smile', grower: 'smile', maintainer: 'calm',
}

/** the mascot as an <svg> (decorative unless a title is given). next/og (satori) takes only intrinsic
 *  elements inside <svg>, so the parts are <g> groups called as plain functions, not components or fragments. */
export function Mascot({ type, size = 96, title, backdrop = true }: { type: Archetype; size?: number; title?: string; backdrop?: boolean }) {
  const color = ARCHETYPE_COPY[type].color
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {backdrop && <circle cx={60} cy={64} r={54} fill={color} fillOpacity={0.14} />}
      {Body({ color })}
      {Face({ mood: MOOD[type] })}
      {Prop({ type })}
    </svg>
  )
}
