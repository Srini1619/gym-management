import { useEffect, useRef, useState } from 'react'
import { Check, Sparkles, XCircle } from 'lucide-react'
import { BG_MODES } from '../lib/bgModes'
import { playUiSound } from '../lib/soundFx'

export default function BgStyleButton({ mode, onCycle, compact = false }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  const current = BG_MODES.find((m) => m.id === mode) ?? BG_MODES[0]
  const isOff = mode === 'off'

  useEffect(() => {
    if (!open) return undefined
    function handleOutside(event) {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    function handleKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Background animation: ${current.label}`}
        className={compact ? 'icon-button' : 'secondary-button'}
        onClick={() => {
          playUiSound('toggle')
          setOpen((prev) => !prev)
        }}
        style={
          compact
            ? {
                width: 34,
                height: 34,
                borderRadius: 8,
                border: isOff ? '1px solid var(--color-rule)' : '1px solid rgb(245 158 11 / 42%)',
                color: isOff ? 'var(--color-subtle)' : '#fbbf24',
                background: isOff ? 'transparent' : 'rgb(245 158 11 / 12%)',
              }
            : {
                minHeight: 34,
                padding: '0 10px',
                color: isOff ? 'var(--color-secondary)' : '#fbbf24',
              }
        }
        title={`Animation: ${current.label} (click to choose from 12+ scenes or OFF)`}
        type="button"
      >
        {isOff ? <XCircle size={15} aria-hidden="true" /> : <Sparkles size={15} aria-hidden="true" />}
        {!compact && <span className="mp-btn-label">{current.label}</span>}
      </button>

      {open && (
        <div
          className="bg-style-menu"
          role="menu"
          aria-label="Background animation scenes"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            zIndex: 80,
            width: 248,
            maxHeight: 360,
            overflowY: 'auto',
            padding: 8,
            borderRadius: 12,
            border: '1px solid rgb(20 184 166 / 38%)',
            background: 'rgba(15, 24, 21, 0.97)',
            boxShadow: '0 18px 46px rgb(0 0 0 / 55%)',
            backdropFilter: 'blur(14px)',
            display: 'grid',
            gap: 4,
          }}
        >
          <p
            style={{
              margin: '2px 8px 6px',
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--color-primary-bright)',
            }}
          >
            Gym Animations ({BG_MODES.length - 1} + Off)
          </p>
          {BG_MODES.map((item) => {
            const active = item.id === mode
            return (
              <button
                key={item.id}
                role="menuitemradio"
                aria-checked={active}
                type="button"
                onClick={() => {
                  playUiSound(item.id === 'off' ? 'tap' : 'toggle')
                  onCycle(item.id)
                  setOpen(false)
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: active
                    ? '1px solid rgb(245 158 11 / 48%)'
                    : '1px solid transparent',
                  background: active
                    ? 'rgb(245 158 11 / 14%)'
                    : 'transparent',
                  color: active ? '#fbbf24' : 'var(--color-cream)',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'grid', gap: 1 }}>
                  <strong style={{ fontSize: 12.5, fontWeight: 650 }}>{item.label}</strong>
                  <small style={{ fontSize: 10.5, color: 'var(--color-secondary)' }}>{item.desc}</small>
                </span>
                {active && <Check size={14} aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
