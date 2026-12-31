import { createContext, useContext } from 'react'
import { DEFAULT_BRAND } from '../lib/brand'

export const GymBrandContext = createContext({
  brand: DEFAULT_BRAND,
  refreshBrand: () => {},
  applyLocalBrand: () => {},
})

export function useGymBrand() {
  return useContext(GymBrandContext)
}
