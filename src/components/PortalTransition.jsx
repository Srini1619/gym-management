import GymLogo from './GymLogo'
import './PortalTransition.css'

const COPY_BY_KIND = {
  join: {
    kicker: 'MEMBERSHIP ENTRY',
    title: 'STEP ONTO THE FLOOR',
    subtitle: 'Preparing your registration…',
  },
  login: {
    kicker: 'ADMIN ACCESS',
    title: 'ADMIN PORTAL',
    subtitle: 'Opening admin sign-in…',
  },
  'member-login': {
    kicker: 'MEMBER ACCESS',
    title: 'MEMBER PORTAL',
    subtitle: 'Opening your member space…',
  },
  checkin: {
    kicker: 'ATTENDANCE KIOSK',
    title: 'FLOOR CHECK-IN',
    subtitle: 'Launching punch scanner…',
  },
  home: {
    kicker: 'THE ROYAL FITNESS MANAGER',
    title: 'BACK HOME',
    subtitle: 'Loading main floor…',
  },
}

export default function PortalTransition({ phase, kind = 'join' }) {
  if (phase === 'idle') {
    return null
  }

  const copy = COPY_BY_KIND[kind] ?? COPY_BY_KIND.join

  return (
    <div
      className={`portal-transition is-${phase} is-kind-${kind}`}
      aria-hidden="true"
    >
      <div className="portal-shutter portal-shutter-left" />
      <div className="portal-shutter portal-shutter-right" />
      <div className="portal-seam" />
      <div className="portal-centerpiece">
        <span className="portal-shockwave" />
        <span className="portal-shockwave portal-shockwave-delayed" />
        <span className="portal-orbit" />
        <span className="portal-emblem" style={{ background: 'transparent', border: 0, boxShadow: 'none' }}>
          <GymLogo size={68} />
        </span>
        <div className="portal-copy">
          <span className="portal-kicker">{copy.kicker}</span>
          <strong className="portal-title">{copy.title}</strong>
          <small className="portal-subtitle">{copy.subtitle}</small>
        </div>
      </div>
    </div>
  )
}
