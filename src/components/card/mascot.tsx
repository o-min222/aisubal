import { ARCHETYPE_COPY, type Archetype } from '@/lib/archetypes'

/**
 * A158: one drawn cat per type (orange tabby in a dark hoodie, the style of the member avatar), each with its prop:
 * lightbulb + sketches (Prototyper), hard hat + hammer + blocks (Builder), broom + sparkles (Sweeper), watering can +
 * sprout + rising arrow (Grower), shield + wrench + server (Maintainer). No character names: the type name is the name.
 * public/cats/{type}.webp for pages (384px, transparent) and {type}.png for next/og (satori has no WebP; card-og.tsx
 * inlines it). Made from the approved drawings by /workspace/a159/cutout.py: the cream background connected to the
 * border is cut out with a soft edge. The disc behind is an opaque light tint of the type colour, so the black
 * hoodie and the outline read on light and dark pages alike.
 */
export const catSrc = (type: Archetype, ext: 'webp' | 'png' = 'webp') => `/cats/${type}.${ext}`

/** the type colour mixed with white (opaque, so it is the same on any page background) */
export function catTint(type: Archetype, k = 0.16): string {
  const n = parseInt(ARCHETYPE_COPY[type].color.slice(1), 16)
  const mix = (c: number) => Math.round(c * k + 255 * (1 - k))
  return `rgb(${mix((n >> 16) & 255)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`
}

/** the cat (decorative unless a title is given) */
export function Mascot({ type, size = 96, title, backdrop = true }: { type: Archetype; size?: number; title?: string; backdrop?: boolean }) {
  return (
    <span className="mascot" style={{ width: size, height: size, background: backdrop ? catTint(type) : undefined }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed 384px transparent WebP; no resizing needed */}
      <img src={catSrc(type)} width={size} height={size} alt={title ?? ''} aria-hidden={title ? undefined : true} decoding="async" draggable={false} />
    </span>
  )
}
