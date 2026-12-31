import { useRef, useState } from 'react'
import { ArrowLeft, Check, ShieldCheck } from 'lucide-react'
import {
  formatAttendanceTime,
  formatDurationMinutes,
  getAttendanceDurationMinutes,
} from '../lib/attendance'
import { useGymBrand } from '../components/useGymBrand'
import GymLogo from '../components/GymLogo'
import { splitBrandName } from '../lib/brand'
import { validatePublicCheckInIdentifier } from '../lib/publicCheckIn'
import './PublicCheckIn.css'

function getResultMessage(result) {
  const action = result.action ?? result.status
  const durationMinutes = result.duration_minutes ??
    getAttendanceDurationMinutes(result.check_in_at, result.check_out_at)

  switch (action) {
    case 'punched_in':
    case 'marked':
      return {
        tone: 'success',
        badge: 'Punched In',
        title: `Welcome, ${result.member_name ?? result.display_name ?? 'member'}!`,
        details: [
          { label: 'Check-in time', value: formatAttendanceTime(result.check_in_at) },
        ],
      }
    case 'punched_out':
      return {
        tone: 'success',
        badge: 'Punched Out',
        title: `Have a great day, ${result.member_name ?? 'member'}.`,
        details: [
          { label: 'Punched in', value: formatAttendanceTime(result.check_in_at) },
          { label: 'Punched out', value: formatAttendanceTime(result.check_out_at) },
          { label: 'Time inside', value: formatDurationMinutes(durationMinutes) },
        ],
      }
    case 'already_punched_out':
    case 'already_checked_out':
      return {
        tone: 'neutral',
        badge: 'Punched Out',
        title: `Today's workout is complete, ${result.member_name ?? 'member'}.`,
        details: [
          { label: 'Punched in', value: formatAttendanceTime(result.check_in_at) },
          { label: 'Punched out', value: formatAttendanceTime(result.check_out_at) },
          { label: 'Total duration', value: formatDurationMinutes(durationMinutes) },
        ],
      }
    case 'already_checked_in':
      return {
        tone: 'neutral',
        badge: 'Punched In',
        title: 'Your check-in is already recorded.',
        details: [
          { label: 'Check-in time', value: formatAttendanceTime(result.check_in_at) },
        ],
      }
    case 'already_marked':
      return {
        tone: 'warning',
        title: 'Attendance is already recorded today.',
        detail: 'Please contact reception if you think this is incorrect.',
      }
    case 'membership_expired':
      return {
        tone: 'error',
        title: 'Membership expired.',
        detail: 'Please contact reception before entering the training floor.',
      }
    case 'membership_not_started':
      return {
        tone: 'warning',
        title: 'Membership is not active yet.',
        detail: 'Please contact reception for help.',
      }
    case 'rate_limited':
      return {
        tone: 'warning',
        title: 'Too many attempts.',
        detail: 'Wait 15 minutes or ask reception to help.',
      }
    case 'check_in_unavailable':
      return {
        tone: 'error',
        title: 'We could not update today’s attendance.',
        detail: 'Please ask reception to check the attendance register.',
      }
    default:
      return {
        tone: 'error',
        title: 'We could not verify that check-in.',
        detail: 'Check your roll number or registered phone and try again.',
      }
  }
}

export default function PublicCheckInPage({ supabase }) {
  const { brand } = useGymBrand()
  const wordmark = splitBrandName(brand.name)
  const [identifier, setIdentifier] = useState('')
  const [result, setResult] = useState(null)
  const [formError, setFormError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef(null)

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')
    setSubmitError('')
    setResult(null)

    const validationError = validatePublicCheckInIdentifier(identifier)
    if (validationError) {
      setFormError(validationError)
      inputRef.current?.focus()
      return
    }
    if (!supabase) {
      setSubmitError('The check-in service is not connected. Please ask reception.')
      return
    }

    setSubmitting(true)
    try {
      const { data, error } = await supabase.rpc('public_attendance_check_in', {
        p_identifier: identifier.trim(),
      })
      if (error) {
        throw new Error(error.message)
      }
      if (!data || typeof data.status !== 'string') {
        throw new Error('The check-in service returned an unexpected response.')
      }
      setResult(getResultMessage(data))
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? `Check-in could not be completed: ${error.message}. Please ask reception.`
          : 'Check-in could not be completed. Please ask reception.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="public-checkin">
      <header className="checkin-header">
        <a className="checkin-brand" href="/" aria-label={`${brand.name} home`}>
          <GymLogo size={32} />
          <span>{wordmark.primary}<span>{wordmark.accent}</span></span>
        </a>
        <a className="checkin-home-link" href="/">
          <ArrowLeft size={14} aria-hidden="true" />
          Gym website
        </a>
      </header>

      <section className="checkin-kiosk" aria-labelledby="checkin-title">
        <div className="checkin-kiosk-rule" />
        <p className="checkin-kicker">Reception · Daily attendance</p>
        <h1 id="checkin-title">Show up.<br />Check in.</h1>
        <p className="checkin-intro">
          Enter your roll number (for example, 100) or registered phone. Use the same button when you leave.
        </p>

        <form className="checkin-form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="checkin-identifier">Roll number or phone number</label>
          <input
            ref={inputRef}
            autoComplete="off"
            autoFocus
            autoCapitalize="characters"
            maxLength={80}
            onChange={(event) => {
              setIdentifier(event.target.value)
              setFormError('')
              setSubmitError('')
              setResult(null)
            }}
            placeholder="100 or +91 98765 43210"
            spellCheck={false}
            type="text"
            value={identifier}
          />
          <small>Use the same phone number you gave the gym.</small>
          {formError && <p className="checkin-form-error" role="alert">{formError}</p>}
          {submitError && <p className="checkin-form-error" role="alert">{submitError}</p>}
          {!supabase && (
            <p className="checkin-form-error" role="alert">
              Online check-in is unavailable until the gym database is connected.
            </p>
          )}
          <button className="checkin-submit" disabled={!supabase || submitting} type="submit">
            {submitting ? 'Checking…' : 'Punch In / Out'}
            <Check size={18} aria-hidden="true" />
          </button>
        </form>

        {result && (
          <div className={`checkin-result checkin-result-${result.tone}`} role="status" aria-live="polite">
            <span className="checkin-result-icon">
              {result.tone === 'success' ? <Check size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
            </span>
            <span>
              {result.badge && <strong className={`checkin-result-badge badge-${result.badge === 'Punched In' ? 'in' : 'out'}`}>{result.badge}</strong>}
              <strong>{result.title}</strong>
              {result.detail && <small>{result.detail}</small>}
              {result.details && (
                <dl className="checkin-result-details">
                  {result.details.map(({ label, value }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </span>
          </div>
        )}

        <div className="checkin-privacy">
          <ShieldCheck size={15} aria-hidden="true" />
          <span>Only today’s attendance is checked. Your account details stay private.</span>
        </div>
      </section>

      <footer className="checkin-footer">
        <span>{brand.name.toUpperCase()}</span>
        <span>{brand.tagline}</span>
      </footer>
    </main>
  )
}
