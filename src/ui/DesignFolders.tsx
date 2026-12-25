import { useState, type ReactNode } from 'react'
import { t } from '../i18n'
import { game } from './runtime'
import { Icon } from './kit/Icon'
import { groupLibrary } from './blueprint/libraryQuery'

function groupDesigns<T extends { id: string }>(list: T[], state = game.state) {
  return groupLibrary(list.map(item => ({ item, design: state.designs[item.id] })), state.designFolders, 'saved')
}

export function designOptions(ids: string[], render?: (id: string) => ReactNode, state = game.state) {
  const option = render ?? ((id: string) => <option key={id} value={id}>{state.designs[id].name}</option>)
  if (!state.designFolders.length) return ids.map(option)
  return groupDesigns(ids.map(id => ({ id })), state).map(group => group.rows.length > 0 &&
    <optgroup key={group.id} label={group.name || t('bp.folder.unfiled')}>
      {group.rows.map(({ item }) => option(item.id))}
    </optgroup>)
}

export function FolderFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const folders = game.state.designFolders
  if (!folders.length) return null
  return <select className="field design-folder-filter" aria-label={t('studio.folder')} value={value} onChange={e => onChange(e.target.value)}>
    <option value="">{t('bp.folder.all')}</option>
    {folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    <option value="unfiled">{t('bp.folder.unfiled')}</option>
  </select>
}

export function useDesignGroups(designId?: string) {
  const [expansion, setExpansion] = useState<Record<string, boolean>>({})
  const currentFolder = (designId && game.state.designs[designId]?.folderId) || 'unfiled'
  return <T extends { id: string }>(list: T[], renderDesign: (design: T) => ReactNode, hideEmpty = false) => {
    const folders = game.state.designFolders
    if (!folders.length) return list.map(renderDesign)
    const groups = groupDesigns(list)
    return groups.map(group => {
      if (hideEmpty && !group.rows.length) return null
      const expanded = expansion[group.id] ?? (group.id === currentFolder)
      const name = group.name || t('bp.folder.unfiled')
      return <section className="dm-group" key={group.id}>
        <div className="lib-folder-bar">
          <button className="lib-folder-toggle" title={name} aria-expanded={expanded}
            onClick={() => setExpansion(prev => ({ ...prev, [group.id]: !expanded }))}>
            <Icon name={expanded ? 'chevronDown' : 'chevron'} size={14} /><Icon name="folder" size={16} />
            <span>{name}</span><small className="mono">{group.rows.length}</small>
          </button>
        </div>
        {expanded && <div className="lib-children">
          {group.rows.length ? group.rows.map(({ item }) => renderDesign(item)) : <div className="lib-empty">{t('bp.folder.empty')}</div>}
        </div>}
      </section>
    })
  }
}
