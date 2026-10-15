import type { SpatialFusion } from '../../core/spatial/types'
import { confluenceEfficiency } from '../../core/spatial/confluence'
import { fmtPct } from '../../core/math/format'
import { t } from '../../i18n'

/** The workshop and layout describe the same dimensionless factors in percent. */
export function spatialFusionMetrics(fusion: Pick<SpatialFusion, 'route' | 'angle' | 'stability'>): string {
  if (fusion.route === 'planar') return t('spatial.planarYield')
  const angle = `${t(fusion.route === 'linked' ? 'spatial.planeAngle' : 'spatial.angle')} ${fmtPct(fusion.angle)}`
  return fusion.route === 'linked'
    ? `${angle} · ${t('spatial.stability')} ${fmtPct(fusion.stability ?? 0)} · ${t('spatial.fusionEfficiency')} ${fmtPct(confluenceEfficiency(fusion))}`
    : angle
}
