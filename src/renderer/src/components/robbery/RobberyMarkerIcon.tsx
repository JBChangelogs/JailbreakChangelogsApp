import { cn } from '@renderer/lib/utils'
import { FIXED_ROBBERIES, MOVING_ROBBERIES } from './mapMarkers'

const files = import.meta.glob<string>('../../assets/robbery-icons/*.png', {
  eager: true,
  query: '?url',
  import: 'default'
})

const normalize = (name: string): string => name.toLowerCase().replace(/[\s_-]/g, '')
const iconsByName = new Map(
  Object.entries(files).map(([path, url]) => {
    const file = path.split('/').pop()!.replace(/\.png$/, '')
    return [normalize(file), { url, luminance: file !== 'Grocery_Store' }]
  })
)

export function RobberyMarkerIcon({
  markerName,
  name,
  className
}: {
  markerName: string
  name: string
  className: string
}): React.JSX.Element | null {
  const icon = iconsByName.get(normalize(markerName)) ?? iconsByName.get(normalize(name))
  if (!icon) return null
  return (
    <span
      aria-hidden="true"
      className={cn('shrink-0 [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]', className)}
      style={{ maskImage: `url("${icon.url}")`, maskMode: icon.luminance ? 'luminance' : 'alpha' }}
    />
  )
}

export function RobberyMarkerDisc({ markerName, name }: { markerName: string; name: string }): React.JSX.Element {
  const moving = MOVING_ROBBERIES[markerName]
  return (
    <span
      className={cn(
        'flex size-7 shrink-0 items-center justify-center rounded-full border-2',
        !moving && 'bg-secondary-bg'
      )}
      style={{ borderColor: moving ?? FIXED_ROBBERIES[markerName]?.color, backgroundColor: moving }}
    >
      <RobberyMarkerIcon
        markerName={markerName}
        name={name}
        className={cn('size-4.5', moving ? 'bg-black' : 'bg-primary-text')}
      />
    </span>
  )
}
