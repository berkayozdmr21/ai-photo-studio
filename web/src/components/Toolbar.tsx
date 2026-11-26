import { useStore } from '../state/store'
import { TOOLS } from '../lib/shortcuts'
import { Icon } from './ui'

export function Toolbar() {
  const s = useStore()
  return (
    <nav className="tools" aria-label="Araçlar">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className="tool"
          aria-pressed={s.tool === t.id}
          aria-label={`${t.label} (${t.key})`}
          aria-keyshortcuts={t.key}
          onClick={() => s.setTool(t.id)}
        >
          <Icon name={t.icon} />
          <kbd aria-hidden="true">{t.key}</kbd>
          <span className="tip" role="tooltip">{t.label} · {t.key}</span>
        </button>
      ))}
    </nav>
  )
}
