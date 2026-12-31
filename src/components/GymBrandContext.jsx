import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_BRAND, normalizeBrand } from '../lib/brand'
import { GymBrandContext } from './useGymBrand'

const BRAND_COLUMNS =
  'gym_name,gym_tagline,gym_phone,gym_email,gym_address,gym_hours,gym_logo_path,gym_capacity'

export function GymBrandProvider({ supabase, children }) {
  const [brand, setBrand] = useState(DEFAULT_BRAND)
  const [version, setVersion] = useState(0)

  const refreshBrand = useCallback(() => {
    setVersion((current) => current + 1)
  }, [])

  const applyLocalBrand = useCallback((nextPartial) => {
    setBrand((current) => ({ ...current, ...nextPartial }))
  }, [])

  useEffect(() => {
    if (!supabase) return undefined
    let cancelled = false

    async function loadBrand() {
      const { data, error } = await supabase
        .from('gym_public_settings')
        .select(BRAND_COLUMNS)
        .eq('id', true)
        .maybeSingle()

      if (cancelled || error || !data) {
        return
      }
      const logoUrl = data.gym_logo_path
        ? supabase.storage.from('gym-branding').getPublicUrl(data.gym_logo_path).data?.publicUrl || ''
        : ''
      setBrand(normalizeBrand(data, logoUrl))
    }

    loadBrand().catch(() => {})
    return () => {
      cancelled = true
    }
  }, [supabase, version])

  useEffect(() => {
    if (brand?.name) {
      document.title = brand.name
    }
  }, [brand?.name])

  return (
    <GymBrandContext.Provider value={{ brand, refreshBrand, applyLocalBrand }}>
      {children}
    </GymBrandContext.Provider>
  )
}
