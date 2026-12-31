export const BG_MODES = [
  { id: 'off', label: 'Off', desc: 'Clean static screen' },
  { id: 'waves', label: 'Pulse Waves', desc: 'Cardio ribbon waves' },
  { id: 'heartbeat', label: 'Live ECG', desc: 'Heart-rate monitor line' },
  { id: 'dumbbells', label: 'Floating Iron', desc: 'Drifting dumbbells' },
  { id: 'plates', label: 'Bumper Plates', desc: 'Spinning Olympic plates' },
  { id: 'fire', label: 'Burn Embers', desc: 'Rising calorie sparks' },
  { id: 'speed', label: 'Sprint Streaks', desc: 'HIIT motion trails' },
  { id: 'bars', label: 'PR Equalizer', desc: 'Power meter bars' },
  { id: 'grid', label: 'Arena Grid', desc: '3D gym floor horizon' },
  { id: 'rings', label: 'Energy Radar', desc: 'Sweeping radar arcs' },
  { id: 'hex', label: 'Carbon Hex', desc: 'Gym floor hex mesh' },
  { id: 'matrix', label: 'Rep Matrix', desc: 'LED dot scoreboard' },
  { id: 'tempo', label: 'Tempo Arcs', desc: 'Kettlebell swing arcs' },
]

const BG_STORAGE_KEY = 'gym-bg-style'

export function getSavedBgMode() {
  try {
    const raw = window.localStorage.getItem(BG_STORAGE_KEY)
    return BG_MODES.some((m) => m.id === raw) ? raw : 'waves'
  } catch {
    return 'waves'
  }
}

export function saveBgMode(mode) {
  try {
    window.localStorage.setItem(BG_STORAGE_KEY, mode)
  } catch {
    // ignore storage errors
  }
}
