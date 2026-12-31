const STORAGE_KEY = 'gym-sound-enabled'
let audioCtx = null

export function isSoundEnabled() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return saved === null ? true : saved === '1'
  } catch {
    return true
  }
}

export function setSoundEnabled(enabled) {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0')
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

function getContext() {
  if (typeof window === 'undefined') return null
  const Ctx = window.AudioContext || window.webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) {
    audioCtx = new Ctx()
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

function playTone(ctx, { freqStart, freqEnd, duration, gainPeak, type = 'sine', delay = 0 }) {
  const now = ctx.currentTime + delay
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freqStart, now)
  if (freqEnd && freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration)
  }
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + duration + 0.02)
}

export function playUiSound(kind = 'tap') {
  if (!isSoundEnabled()) return
  const ctx = getContext()
  if (!ctx) return

  if (kind === 'success') {
    playTone(ctx, { freqStart: 523.25, freqEnd: 523.25, duration: 0.14, gainPeak: 0.06, type: 'triangle' })
    playTone(ctx, { freqStart: 783.99, freqEnd: 783.99, duration: 0.22, gainPeak: 0.055, type: 'triangle', delay: 0.075 })
    return
  }

  if (kind === 'toggle') {
    playTone(ctx, { freqStart: 420, freqEnd: 640, duration: 0.075, gainPeak: 0.045, type: 'sine' })
    return
  }

  if (kind === 'error') {
    playTone(ctx, { freqStart: 220, freqEnd: 165, duration: 0.13, gainPeak: 0.055, type: 'triangle' })
    playTone(ctx, { freqStart: 175, freqEnd: 130, duration: 0.16, gainPeak: 0.05, type: 'triangle', delay: 0.09 })
    return
  }

  // Default ultra-crisp tactile tap sound
  playTone(ctx, { freqStart: 560, freqEnd: 260, duration: 0.055, gainPeak: 0.04, type: 'triangle' })
}
