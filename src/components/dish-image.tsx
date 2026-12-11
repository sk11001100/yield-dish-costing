import { UtensilsCrossed } from 'lucide-react'
import { cn } from '@/lib/utils'

// Photos made with `bun run images` land in src/assets/images as WebP. Only files that exist are bundled,
// so a dish without a photo shows a calm placeholder instead of a broken image.
const files = import.meta.glob<string>('../assets/images/*.webp', { eager: true, query: '?url', import: 'default' })
const IMAGES = new Map(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace(/\.webp$/, ''), url]))

export function imageUrl(name: string | null | undefined): string | null {
  return name ? (IMAGES.get(name) ?? null) : null
}

export function DishImage({
  image,
  name,
  className,
  sizes,
}: {
  image: string | null | undefined
  name: string
  className?: string
  sizes?: string
}) {
  const url = imageUrl(image)
  if (!url) {
    return (
      <div className={cn('grid place-items-center bg-[repeating-linear-gradient(135deg,oklch(0.25_0.003_70)_0_10px,oklch(0.23_0.003_70)_10px_20px)] text-foreground/25', className)} role="img" aria-label={name}>
        <UtensilsCrossed className="size-[28%] max-h-8 max-w-8" strokeWidth={1.5} />
      </div>
    )
  }
  return <img src={url} alt={name} loading="lazy" decoding="async" sizes={sizes} className={cn('object-cover', className)} />
}
