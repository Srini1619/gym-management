export const DEFAULT_BRAND = {
  name: 'The Royal Fitness Manager',
  tagline: 'Train with intent',
  phone: '',
  email: '',
  address: '',
  hours: '',
  logoPath: '',
  logoUrl: '',
  capacity: 40,
  publicBaseUrl: '',
}

export function splitBrandName(name) {
  const clean = String(name || DEFAULT_BRAND.name).trim() || DEFAULT_BRAND.name
  const parts = clean.split(/\s+/)
  if (parts.length === 1) {
    return { primary: parts[0].toUpperCase(), accent: '' }
  }
  return {
    primary: parts.slice(0, -1).join(' ').toUpperCase(),
    accent: ` ${parts[parts.length - 1].toUpperCase()}`,
  }
}

export function normalizeBrand(row, logoUrl = '') {
  if (!row || typeof row !== 'object') {
    return { ...DEFAULT_BRAND }
  }
  const capacityNum = Number(row.gym_capacity)
  return {
    name: String(row.gym_name || '').trim() || DEFAULT_BRAND.name,
    tagline: String(row.gym_tagline || '').trim() || DEFAULT_BRAND.tagline,
    phone: String(row.gym_phone || '').trim(),
    email: String(row.gym_email || '').trim(),
    address: String(row.gym_address || '').trim(),
    hours: String(row.gym_hours || '').trim(),
    logoPath: String(row.gym_logo_path || '').trim(),
    logoUrl: String(logoUrl || '').trim(),
    capacity: Number.isFinite(capacityNum) && capacityNum >= 1 ? Math.round(capacityNum) : DEFAULT_BRAND.capacity,
    publicBaseUrl: String(row.public_base_url || '').trim(),
  }
}

export function validateBrandSettings(fields) {
  const name = String(fields?.name ?? '').trim()
  if (name.length < 2 || name.length > 80) {
    return 'Gym name must be between 2 and 80 characters.'
  }
  const tagline = String(fields?.tagline ?? '').trim()
  if (tagline.length > 120) {
    return 'Tagline must be 120 characters or fewer.'
  }
  const email = String(fields?.email ?? '').trim()
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return 'Enter a valid support/owner email address or leave it blank.'
  }
  const phone = String(fields?.phone ?? '').trim()
  if (phone && phone.length > 32) {
    return 'Phone number must be 32 characters or fewer.'
  }
  const capacity = Number(fields?.capacity)
  if (!Number.isFinite(capacity) || capacity < 1 || capacity > 2000) {
    return 'Gym floor capacity must be between 1 and 2000.'
  }
  const baseUrl = String(fields?.publicBaseUrl ?? '').trim()
  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl)
      if (!['https:', 'http:'].includes(parsed.protocol)) {
        return 'Public website URL must start with https:// or http://.'
      }
    } catch {
      return 'Enter a valid public website URL (e.g. https://yourgym.in) or leave it blank.'
    }
  }
  return null
}
