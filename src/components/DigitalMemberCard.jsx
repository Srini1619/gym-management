import { useEffect, useState } from 'react'
import { Award, Flame } from 'lucide-react'
import { useGymBrand } from './useGymBrand'
import GymLogo from './GymLogo'
import QRCode from 'qrcode'
import { formatDate } from '../lib/membership'
import './SmartGymSuite.css'

export default function DigitalMemberCard({ member, stats, status, photoUrl }) {
  const { brand } = useGymBrand()
  const [qrUrl, setQrUrl] = useState('')
  const [tilt, setTilt] = useState({ x: 0, y: 0 })

  useEffect(() => {
    if (!member?.roll_number) return undefined
    let cancelled = false
    QRCode.toDataURL(String(member.roll_number), {
      width: 180,
      margin: 1,
      color: { dark: '#0C111B', light: '#EAF1FB' },
    })
      .then((url) => {
        if (!cancelled) setQrUrl(url)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [member?.roll_number])

  function handleMove(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    const px = (event.clientX - rect.left) / rect.width - 0.5
    const py = (event.clientY - rect.top) / rect.height - 0.5
    setTilt({ x: Number((-py * 10).toFixed(2)), y: Number((px * 12).toFixed(2)) })
  }

  function resetTilt() {
    setTilt({ x: 0, y: 0 })
  }

  const badge = stats?.badge ?? { label: 'First Rep', tier: 'rookie' }

  return (
    <div
      className="digital-id-stage"
      onMouseMove={handleMove}
      onMouseLeave={resetTilt}
    >
      <article
        className={`digital-id-card tier-${badge.tier}`}
        style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
        aria-label={`Digital membership card for ${member.full_name}`}
      >
        <div className="digital-id-sheen" aria-hidden="true" />
        <div className="digital-id-top">
          <div className="digital-id-brand">
            <GymLogo size={32} />
            <div>
              <strong>{brand.name.toUpperCase()}</strong>
              <small>DIGITAL MEMBER PASS</small>
            </div>
          </div>
          <span className={`digital-id-status is-${status}`}>{status === 'active' ? 'ACTIVE' : String(status).toUpperCase()}</span>
        </div>

        <div className="digital-id-body">
          <div className="digital-id-info">
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 6 }}>
              {photoUrl && (
                <img
                  src={photoUrl}
                  alt={member.full_name}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: '999px',
                    objectFit: 'cover',
                    border: '2px solid #3B82F6',
                    flex: '0 0 auto',
                  }}
                />
              )}
              <div style={{ minWidth: 0 }}>
                <p className="digital-id-name">{member.full_name}</p>
                <p className="digital-id-roll" style={{ marginBottom: 0 }}>ROLL #{member.roll_number}</p>
              </div>
            </div>
            <div className="digital-id-chips">
              <span className="digital-id-chip">
                <Flame size={12} aria-hidden="true" />
                {stats?.currentStreak ?? 0}-day streak
              </span>
              <span className="digital-id-chip is-badge">
                <Award size={12} aria-hidden="true" />
                {badge.label}
              </span>
            </div>
            <dl className="digital-id-meta">
              <div><dt>Plan</dt><dd>{member.membership_plan}</dd></div>
              <div><dt>Valid Thru</dt><dd>{formatDate(member.membership_end_date)}</dd></div>
              <div><dt>30D Visits</dt><dd>{stats?.visits30d ?? 0}</dd></div>
            </dl>
          </div>
          <div className="digital-id-qr-wrap">
            {qrUrl ? (
              <img src={qrUrl} alt={`Check-in QR for roll ${member.roll_number}`} />
            ) : (
              <span>QR</span>
            )}
            <small>Scan at desk</small>
          </div>
        </div>
      </article>
    </div>
  )
}
