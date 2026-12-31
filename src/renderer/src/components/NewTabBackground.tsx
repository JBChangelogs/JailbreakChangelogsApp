import { useEffect, useState } from 'react'
import { useTheme } from '@renderer/contexts/ThemeContext'
import { usePaneActive } from '@renderer/hooks/usePaneActive'
import { cn } from '@renderer/lib/utils'

const BACKGROUNDS = 'https://assets.jailbreakchangelogs.com/assets/backgrounds'
const WINTER_IMAGES = Array.from({ length: 4 }, (_, i) => `${BACKGROUNDS}/Winter/Winter_${i + 1}.webp`)
const REGULAR_IMAGES = Array.from({ length: 36 }, (_, i) => `${BACKGROUNDS}/v2/background${i + 1}.webp`)

const isHolidaySeason = (date: Date): boolean => date.getMonth() === 11 || (date.getMonth() === 0 && date.getDate() === 1)

function heroImages(): string[] {
  const all = isHolidaySeason(new Date()) ? WINTER_IMAGES : REGULAR_IMAGES
  const start = Math.floor(Math.random() * all.length)
  return [...all.slice(start), ...all.slice(0, start)]
}
const ROTATE_MS = 10_000
const FADE_MS = 1_000
const LAYER = 'absolute inset-0 h-full w-full object-cover object-[center_70%] transition-opacity duration-1000 motion-reduce:transition-none'

function useRotation(images: string[]): { index: number; fading: boolean } {
  const active = usePaneActive()
  const [index, setIndex] = useState(0)
  const [fading, setFading] = useState(false)
  useEffect(() => {
    if (!active || images.length <= 1) return undefined
    let timeout: ReturnType<typeof setTimeout>
    const interval = setInterval(() => {
      setFading(true)
      timeout = setTimeout(() => {
        setFading(false)
        setIndex((i) => (i + 1) % images.length)
      }, FADE_MS)
    }, ROTATE_MS)
    return () => {
      clearInterval(interval)
      clearTimeout(timeout)
      setFading(false)
    }
  }, [active, images.length])
  return { index, fading }
}

export function NewTabBackground(): React.JSX.Element {
  const { customTheme } = useTheme()
  const themed = customTheme?.background ?? null
  const [hero] = useState(heroImages)
  const images = themed ? [themed] : hero
  const { index, fading } = useRotation(images)
  const top = index % 2

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 isolate overflow-hidden">
      {images.length === 1 ? (
        <img src={images[0]} alt="" draggable={false} className={LAYER} />
      ) : (
        [0, 1].map((layer) => (
          <img
            key={layer}
            src={images[(layer === top ? index : index + 1) % images.length]}
            alt=""
            draggable={false}
            className={cn(LAYER, layer === top ? 'z-10' : 'z-0', layer === top && fading ? 'opacity-0' : 'opacity-100')}
          />
        ))
      )}
      <div className="absolute inset-0 z-20 bg-primary-bg/75" />
      <div className="absolute inset-0 z-20 bg-[radial-gradient(circle_at_50%_35%,transparent_0%,var(--color-primary-bg)_85%)] opacity-70" />
      <div className="absolute inset-x-0 bottom-0 z-20 h-32 bg-linear-to-t from-primary-bg to-transparent" />
    </div>
  )
}
