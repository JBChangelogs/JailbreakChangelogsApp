import { useEffect } from 'react'
import { applyPityScan } from '@renderer/components/hyperchrome/PityCalculator'
import { parsePityScan } from '@shared/tradeScan'

export function usePityTracking(): void {
  useEffect(
    () =>
      window.api.scanner.onPityScan((detections) => {
        const scan = parsePityScan(detections)
        const updated = scan && applyPityScan(scan)
        if (!scan || !updated) return
        const pct = Number(scan.pity.toFixed(1))
        void window.api.notifications.show({
          id: 'pity-tracked',
          title: `${updated.name} pity updated`,
          body: `${updated.robbery} bonus roll: ${pct}% to guaranteed HyperChrome.${pct >= 100 ? ' Your next roll is a level-up.' : ''}`
        })
      }),
    []
  )
}
