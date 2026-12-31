export const BG_MODES = [
  { id: 'waves', label: 'Pulse Waves' },
  { id: 'grid', label: 'Arena Grid' },
  { id: 'rings', label: 'Energy Radar' },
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
