import { useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { isSoundEnabled, playUiSound, setSoundEnabled } from '../lib/soundFx'

export default function SoundToggleButton({ compact = false }) {
  const [enabled, setEnabled] = useState(() => isSoundEnabled())

  function handleToggle(event) {
    event.stopPropagation()
    const next = !enabled
    setEnabled(next)
    setSoundEnabled(next)
    if (next) {
      playUiSound('success')
    }
  }

  return (
    <button
      aria-label={enabled ? 'Mute click sound effects' : 'Enable click sound effects'}
      aria-pressed={enabled}
      className={compact ? 'icon-button' : 'secondary-button'}
      onClick={handleToggle}
      style={
        compact
          ? {
              width: 34,
              height: 34,
              borderRadius: 8,
              border: '1px solid var(--color-rule)',
              color: enabled ? 'var(--color-primary-bright)' : 'var(--color-subtle)',
              background: enabled ? 'var(--color-primary-tint)' : 'transparent',
            }
          : {
              minHeight: 34,
              padding: '0 10px',
              color: enabled ? 'var(--color-primary-bright)' : 'var(--color-secondary)',
            }
      }
      title={enabled ? 'Sound effects ON (click to mute)' : 'Sound effects OFF (click to enable)'}
      type="button"
    >
      {enabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
      {!compact && <span className="mp-btn-label">{enabled ? 'Sound' : 'Muted'}</span>}
    </button>
  )
}
