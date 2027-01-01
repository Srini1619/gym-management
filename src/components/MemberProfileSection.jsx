import { useRef, useState } from 'react'
import { Award, CalendarDays, Camera, Flame, Sparkles, Trash2, Trophy } from 'lucide-react'
import { formatDate } from '../lib/membership'
import { STREAK_BADGES } from '../lib/streaks'
import './MemberProfileSection.css'

const MAX_PHOTO_BYTES = 2 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function getMonthGrid(todayIso) {
  const [year, month, day] = String(todayIso).split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)))
  return { year, month, todayDay: day, daysInMonth, monthLabel }
}

export default function MemberProfileSection({
  supabase,
  userId,
  member,
  stats,
  status,
  today,
  photoUrl,
  onPhotoUpdated,
}) {
  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoMessage, setPhotoMessage] = useState('')

  const { year, month, todayDay, daysInMonth, monthLabel } = getMonthGrid(today)
  const presentDaySet = new Set(
    (stats?.monthPresentDates ?? []).map((iso) => Number(String(iso).slice(8, 10))),
  )
  const monthAttendancePct = todayDay > 0
    ? Math.min(Math.round(((stats?.visitsThisMonth ?? 0) / todayDay) * 100), 100)
    : 0
  const initials = String(member?.full_name ?? 'M')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

  async function handleFileSelect(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase || !userId) return

    setPhotoError('')
    setPhotoMessage('')

    if (!ALLOWED_TYPES.includes(file.type)) {
      setPhotoError('Choose a JPG, PNG, or WebP photo.')
      return
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('Photo must be 2 MB or smaller.')
      return
    }

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const storagePath = `${userId}/avatar-${Date.now()}.${ext}`

    setUploading(true)
    try {
      const { error: uploadError } = await supabase.storage
        .from('member-photos')
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        })
      if (uploadError) {
        throw new Error(uploadError.message)
      }

      const { error: rpcError } = await supabase.rpc('update_my_member_photo', {
        p_photo_path: storagePath,
      })
      if (rpcError) {
        throw new Error(rpcError.message)
      }

      if (member.photo_path && member.photo_path !== storagePath) {
        await supabase.storage.from('member-photos').remove([member.photo_path]).catch(() => {})
      }

      setPhotoMessage('Profile photo updated!')
      if (onPhotoUpdated) onPhotoUpdated(storagePath)
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Could not upload photo. Ensure migration 20261230000014_member_profile_photo.sql is applied.',
      )
    } finally {
      setUploading(false)
    }
  }

  async function handleRemovePhoto() {
    if (!supabase || !member?.photo_path) return
    setPhotoError('')
    setPhotoMessage('')
    setUploading(true)
    try {
      const oldPath = member.photo_path
      const { error: rpcError } = await supabase.rpc('update_my_member_photo', {
        p_photo_path: null,
      })
      if (rpcError) throw new Error(rpcError.message)
      await supabase.storage.from('member-photos').remove([oldPath]).catch(() => {})
      setPhotoMessage('Profile photo removed.')
      if (onPhotoUpdated) onPhotoUpdated(null)
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not remove photo.')
    } finally {
      setUploading(false)
    }
  }

  const rank = stats?.rank ?? { label: 'Rookie', points: 0, nextPoints: 100, progressPct: 0 }

  return (
    <div className="profile-shell">
      {/* Pro Athlete Hero Card */}
      <section className="panel profile-hero-card" aria-label="Member profile header">
        <div className="profile-avatar-block">
          <div className="profile-avatar-ring">
            {photoUrl ? (
              <img className="profile-avatar-img" src={photoUrl} alt={`${member.full_name} profile`} />
            ) : (
              <span className="profile-avatar-fallback">{initials || 'M'}</span>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={handleFileSelect}
          />
          <button
            className="profile-camera-btn"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title="Upload profile photo"
            type="button"
          >
            <Camera size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="profile-hero-main">
          <div className="profile-hero-top">
            <div>
              <span className="profile-rank-pill">
                <Trophy size={11} aria-hidden="true" />
                {rank.label}
              </span>
              <h2>{member.full_name}</h2>
              <p className="profile-subline">
                Roll #{member.roll_number}
                {(member.age || member.gender)
                  ? ` · ${[member.age ? `${member.age} yrs` : '', member.gender].filter(Boolean).join(', ')}`
                  : ''}{' '}
                · {member.membership_plan} ·{' '}
                <span className={`profile-status-text is-${status}`}>
                  {status === 'active' ? 'Active' : status === 'expiring-soon' ? 'Expiring soon' : status === 'expired' ? 'Expired' : 'Upcoming'}
                </span>
              </p>
            </div>
            <div className="profile-points-hero">
              <strong>{stats?.points ?? 0}</strong>
              <small>GYM POINTS</small>
            </div>
          </div>

          <div className="profile-xp-block">
            <div className="profile-xp-labels">
              <span>Level progress ({rank.label})</span>
              <span>
                {rank.nextPoints ? `${rank.points} / ${rank.nextPoints} pts` : 'Max Rank Reached'}
              </span>
            </div>
            <div className="profile-xp-track" role="progressbar" aria-valuenow={rank.progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div className="profile-xp-fill" style={{ width: `${Math.max(rank.progressPct, 4)}%` }} />
            </div>
          </div>

          <div className="profile-photo-actions">
            <button
              className="secondary-button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              <Camera size={13} aria-hidden="true" />
              {uploading ? 'Uploading…' : photoUrl ? 'Change photo' : 'Add profile photo'}
            </button>
            {photoUrl && (
              <button
                className="secondary-button profile-remove-btn"
                disabled={uploading}
                onClick={handleRemovePhoto}
                type="button"
              >
                <Trash2 size={13} aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
          {photoError && <p className="form-error" style={{ margin: '6px 0 0' }} role="alert">{photoError}</p>}
          {photoMessage && <p className="profile-success-note" role="status">{photoMessage}</p>}
        </div>
      </section>

      {/* 4 Balanced Stat Tiles */}
      <section className="profile-stats-grid" aria-label="Attendance and points summary">
        <article className="panel profile-stat-tile">
          <span className="profile-stat-icon is-cobalt"><Sparkles size={15} /></span>
          <small>Total Points</small>
          <strong>{stats?.points ?? 0}</strong>
          <span>+10 per visit + streak bonus</span>
        </article>
        <article className="panel profile-stat-tile">
          <span className="profile-stat-icon is-green"><CalendarDays size={15} /></span>
          <small>This Month</small>
          <strong>{stats?.visitsThisMonth ?? 0} <em>days</em></strong>
          <span>{monthAttendancePct}% consistency in {monthLabel.split(' ')[0]}</span>
        </article>
        <article className="panel profile-stat-tile">
          <span className="profile-stat-icon is-amber"><Flame size={15} /></span>
          <small>Current Streak</small>
          <strong>{stats?.currentStreak ?? 0} <em>days</em></strong>
          <span>{stats?.badge?.label ?? 'First Rep'}</span>
        </article>
        <article className="panel profile-stat-tile">
          <span className="profile-stat-icon is-cobalt"><Trophy size={15} /></span>
          <small>Best Streak</small>
          <strong>{stats?.longestStreak ?? 0} <em>days</em></strong>
          <span>{stats?.totalPresent ?? 0} total visits logged</span>
        </article>
      </section>

      {/* Monthly Attendance Calendar Grid + Details */}
      <section className="profile-two-col">
        <article className="panel profile-card">
          <div className="profile-card-head">
            <div>
              <p className="panel-kicker">Monthly consistency</p>
              <h3>{monthLabel}</h3>
            </div>
            <span className="smart-live-pill tone-moderate">
              {stats?.visitsThisMonth ?? 0} / {daysInMonth} days
            </span>
          </div>
          <div className="profile-cal-grid" role="img" aria-label={`${stats?.visitsThisMonth ?? 0} visits in ${monthLabel}`}>
            {Array.from({ length: daysInMonth }, (_, idx) => {
              const d = idx + 1
              const attended = presentDaySet.has(d)
              const isToday = d === todayDay
              const isFuture = d > todayDay
              return (
                <div
                  key={`${year}-${month}-${d}`}
                  className={`profile-cal-cell${attended ? ' is-present' : ''}${isToday ? ' is-today' : ''}${isFuture ? ' is-future' : ''}`}
                  title={`Day ${d}${attended ? ' — Present' : isFuture ? '' : ' — Not logged'}`}
                >
                  {d}
                </div>
              )
            })}
          </div>
          <div className="profile-cal-legend">
            <span><i className="is-present" /> Present</span>
            <span><i className="is-today" /> Today</span>
            <span><i /> Not logged</span>
          </div>
        </article>

        <article className="panel profile-card">
          <div className="profile-card-head">
            <div>
              <p className="panel-kicker">Member record</p>
              <h3>Personal details</h3>
            </div>
          </div>
          <dl className="profile-info-list">
            <div><dt>Full Name</dt><dd>{member.full_name}</dd></div>
            <div><dt>Roll Number</dt><dd>#{member.roll_number}</dd></div>
            <div><dt>Phone</dt><dd>{member.phone_number}</dd></div>
            <div><dt>Email</dt><dd>{member.email || 'Not provided'}</dd></div>
            <div><dt>Joined On</dt><dd>{formatDate(member.join_date)}</dd></div>
            <div><dt>Plan Valid Thru</dt><dd>{formatDate(member.membership_end_date)}</dd></div>
          </dl>
        </article>
      </section>

      {/* Streak Badges Showcase */}
      <article className="panel profile-card">
        <div className="profile-card-head">
          <div>
            <p className="panel-kicker">Milestones</p>
            <h3>Streak Badges</h3>
          </div>
          <Award size={17} style={{ color: '#5eead4' }} aria-hidden="true" />
        </div>
        <div className="profile-badges-grid">
          {STREAK_BADGES.map((badge) => {
            const unlocked = (stats?.longestStreak ?? 0) >= badge.min
            return (
              <div className={`profile-badge-card${unlocked ? ' is-unlocked' : ''}`} key={badge.key}>
                <span className="profile-badge-icon">
                  <Award size={16} aria-hidden="true" />
                </span>
                <strong>{badge.label}</strong>
                <small>{badge.desc}</small>
              </div>
            )
          })}
        </div>
      </article>
    </div>
  )
}
