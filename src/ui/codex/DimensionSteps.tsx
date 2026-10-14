import {DIMENSION_LEARNING} from '../../core/spatial/chapter'
import {R} from '../../core/registry'
import {game} from '../runtime'
import {t,useLocale} from '../../i18n'
import {useGameChange} from '../store'
import './dimension.css'
export function DimensionSteps({chapter,onPick}:{chapter:number;onPick:(id:string)=>void}) {
 useLocale();useGameChange();const row=DIMENSION_LEARNING[Math.max(0,Math.min(5,chapter-1))]
 const buttons=(keys:readonly string[])=>keys.filter(k=>!game.researchMaxed('r.dimension.'+k)).map(k=>{const id='r.dimension.'+k,r=R.research.must(id);return <button className="btn ghost sm" key={id} onClick={()=>onPick(id)}>{t(r.nameKey)}</button>})
 return <div className="dimension-next"><p className="dim">{t('dimension.hint.'+row.hint)}</p><div className="dimension-actions">{buttons(row.required)}</div>{row.optional.length>0&&<details><summary>{t('dimension.optional')}</summary><p className="dim">{t('dimension.optional.help')}</p><div className="dimension-actions">{buttons(row.optional)}</div></details>}</div>
}
