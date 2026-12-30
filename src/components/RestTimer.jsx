import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Plus, RotateCcw, Timer, Volume2, VolumeX } from 'lucide-react'
import './RestTimer.css'

const PRESETS = [60, 90, 120, 180]

function playCompletionChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(740, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(1040, ctx.currentTime + 0.16)
    gain.gain.setValueAtTime(0.18, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.46)
    osc.onended = () => ctx.close().catch(() => {})
  } catch {
    // ignore audio block errors
  }
}

function formatTime(totalSeconds) {
  const safe = Math.max(0, Math.round(totalSeconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function RestTimer({ autoStartSignal = 0 }) {
  const [duration, setDuration] = useState(90)
  const [remaining, setRemaining] = useState(90)
  const [running, setRunning] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
  const [finished, setFinished] = useState(false)
  const lastSignalRef = useRef(autoStartSignal)

  useEffect(() => {
    if (autoStartSignal > 0 && autoStartSignal !== lastSignalRef.current) {
      lastSignalRef.current = autoStartSignal
      setRemaining(duration)
      setFinished(false)
      setRunning(true)
    }
  }, [autoStartSignal, duration])

  useEffect(() => {
    if (!running) return undefined
    const timer = window.setInterval(() => {
      setRemaining((current) => {
        if (current <= 1) {
          window.clearInterval(timer)
          setRunning(false)
          setFinished(true)
          if (soundOn) playCompletionChime()
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate([180, 80, 180])
          }
          return 0
        }
        return current - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [running, soundOn])

  function selectPreset(seconds) {
    setDuration(seconds)
    setRemaining(seconds)
    setFinished(false)
    setRunning(true)
  }

  function addSeconds(extra) {
    setDuration((d) => Math.max(d, remaining + extra))
    setRemaining((r) => r + extra)
    setFinished(false)
  }

  function reset() {
    setRunning(false)
    setFinished(false)
    setRemaining(duration)
  }

  const radius = 44
  const circumference = 2 * Math.PI * radius
  const ratio = duration > 0 ? Math.max(0, Math.min(1, remaining / duration)) : 0
  const dashOffset = circumference * (1 - ratio)

  return (
    <section className={`panel rest-timer-card${finished ? ' is-finished' : ''}`} aria-label="Rest timer">
      <div className="rest-timer-head">
        <div>
          <p className="panel-kicker">Between sets</p>
          <h2><Timer size={15} aria-hidden="true" /> Rest Timer</h2>
        </div>
        <button
          aria-label={soundOn ? 'Mute timer chime' : 'Unmute timer chime'}
          className="smart-icon-refresh"
          onClick={() => setSoundOn((v) => !v)}
          type="button"
        >
          {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
        </button>
      </div>

      <div className="rest-timer-body">
        <div className="rest-timer-ring" role="timer" aria-live="off">
          <svg viewBox="0 0 108 108">
            <circle className="rest-ring-track" cx="54" cy="54" r={radius} />
            <circle
              className="rest-ring-progress"
              cx="54"
              cy="54"
              r={radius}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="rest-timer-readout">
            <strong>{formatTime(remaining)}</strong>
            <small>{finished ? 'GO! NEXT SET' : running ? 'RESTING' : 'READY'}</small>
          </div>
        </div>

        <div className="rest-timer-controls">
          <div className="rest-timer-presets">
            {PRESETS.map((sec) => (
              <button
                key={sec}
                type="button"
                className={`rest-preset-btn${duration === sec ? ' is-active' : ''}`}
                onClick={() => selectPreset(sec)}
              >
                {sec >= 120 ? `${sec / 60}m` : `${sec}s`}
              </button>
            ))}
          </div>
          <div className="rest-timer-actions">
            <button
              className="primary-button"
              onClick={() => {
                if (remaining === 0) setRemaining(duration)
                setFinished(false)
                setRunning((r) => !r)
              }}
              type="button"
            >
              {running ? <Pause size={14} /> : <Play size={14} />}
              {running ? 'Pause' : remaining === 0 ? 'Restart' : 'Start'}
            </button>
            <button className="secondary-button" onClick={() => addSeconds(15)} type="button">
              <Plus size={13} /> 15s
            </button>
            <button className="secondary-button" onClick={reset} type="button" aria-label="Reset rest timer">
              <RotateCcw size={13} />
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
