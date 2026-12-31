import { useGymBrand } from './useGymBrand'

export default function GymLogo({ size = 34, className = '', logoUrl: logoUrlOverride }) {
  const { brand } = useGymBrand()
  const resolvedLogoUrl = logoUrlOverride !== undefined ? logoUrlOverride : brand?.logoUrl

  if (resolvedLogoUrl) {
    return (
      <img
        alt=""
        aria-hidden="true"
        className={className}
        src={resolvedLogoUrl}
        style={{
          width: size,
          height: size,
          borderRadius: Math.max(6, Math.round(size * 0.22)),
          objectFit: 'cover',
          border: '1px solid rgb(20 184 166 / 45%)',
          background: '#0b1210',
          flex: '0 0 auto',
        }}
      />
    )
  }

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gymCobaltBg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="55%" stopColor="#0d9488" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
        <linearGradient id="gymPlateShine" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f2efe9" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#f2efe9" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      {/* Beveled hexagonal athletic plate */}
      <path
        d="M32 3.5L56.5 17.5V46.5L32 60.5L7.5 46.5V17.5L32 3.5Z"
        fill="url(#gymCobaltBg)"
        stroke="url(#gymPlateShine)"
        strokeWidth="2"
      />
      {/* Stylized kinetic barbell + chevron power mark */}
      <path
        d="M17 24V40M22.5 19.5V44.5M41.5 19.5V44.5M47 24V40"
        stroke="#f2efe9"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      <path
        d="M22.5 32H41.5"
        stroke="#f2efe9"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      {/* Center lightning strength tick in Warm Brass */}
      <path
        d="M32 23.5L29 31.5H35L32 40.5"
        stroke="#F59E0B"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
