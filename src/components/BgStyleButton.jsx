import { Sparkles } from 'lucide-react'
import { BG_MODES } from '../lib/bgModes'
import { playUiSound } from '../lib/soundFx'

export default function BgStyleButton({ mode, onCycle, compact = false }) {
  const current = BG_MODES.find((m) => m.id === mode) ?? BG_MODES[0]

  function handleClick(event) {
    event.stopPropagation()
    const idx = BG_MODES.findIndex((m) => m.id === mode)
    const next = BG_MODES[(idx + 1) % BG_MODES.length]
    playUiSound('toggle')
    onCycle(next.id)
  }

  return (
    <button
      aria-label={`Change background animation (currently ${current.label})`}
      className={compact ? 'icon-button' : 'secondary-button'}
      onClick={handleClick}
      style={
        compact
          ? {
              width: 34,
              height: 34,
              borderRadius: 8,
              border: '1px solid rgb(245 158 11 / 38%)',
              color: '#fbbf24',
              background: 'rgb(245 158 11 / 12%)',
            }
          : {
              minHeight: 34,
              padding: '0 10px',
              color: '#fbbf24',
              borderColor: 'rgb(245 158 11 / 38%)',
            }
      }
      title={`Animation: ${current.label} (click to switch!)`}
      type="button"
    >
      <Sparkles size={15} aria-hidden="true" />
      {!compact && <span className="mp-btn-label">{current.label}</span>}
    </button>
  )
}
