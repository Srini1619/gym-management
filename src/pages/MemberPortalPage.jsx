import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  CalendarDays,
  Clock3,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Receipt,
  RefreshCw,
  Sparkles,
  UserRound,
  WalletCards,
  X,
  Zap,
} from 'lucide-react'
import BgStyleButton from '../components/BgStyleButton'
import DigitalMemberCard from '../components/DigitalMemberCard'
import { useGymBrand } from '../components/useGymBrand'
import GymLogo from '../components/GymLogo'
import { splitBrandName } from '../lib/brand'
import InstallAppButton from '../components/InstallAppButton'
import LiveCrowdMeter from '../components/LiveCrowdMeter'
import MemberProfileSection from '../components/MemberProfileSection'
import ProgressTracker from '../components/ProgressTracker'
import PushAlertButton from '../components/PushAlertButton'
import RestTimer from '../components/RestTimer'
import SoundToggleButton from '../components/SoundToggleButton'
import StreakLeaderboard from '../components/StreakLeaderboard'
import UpiQrCard from '../components/UpiQrCard'
import { playUiSound } from '../lib/soundFx'
import {
  formatCurrency,
  formatDate,
  getMembershipStatus,
  localDateISO,
} from '../lib/membership'
import {
  formatAttendanceTime,
  formatDurationMinutes,
  getAttendanceDurationMinutes,
  getAttendancePunchStatus,
} from '../lib/attendance'
import { calculateAttendanceStats } from '../lib/streaks'
import { loadRazorpayCheckoutScript } from '../lib/upi'
import {
  PPL_DAYS_META,
  getDayNameInIST,
  getTodayWorkoutForPlan,
  isPplPlan,
} from '../lib/workoutSchedule'
import '../Modules.css'
import './PaymentsPage.css'
import './MemberLogin.css'
import './MemberPortalLayout.css'

const MEMBER_COLUMNS =
  'id,full_name,roll_number,phone_number,email,age,gender,join_date,membership_plan,membership_start_date,membership_end_date,membership_fees,payment_status,photo_path,expiry_override_allowed'
const HISTORY_LIMIT = 120

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function statusLabel(status) {
  return {
    active: 'Active',
    'expiring-soon': 'Expiring soon',
    expired: 'Expired',
    upcoming: 'Upcoming',
  }[status]
}

function daysUntil(dateValue, today) {
  return Math.ceil(
    (Date.parse(`${dateValue}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  )
}

function paymentMethodLabel(method) {
  return {
    cash: 'Cash',
    upi: 'GPay / UPI',
    card: 'Card',
    bank_transfer: 'Bank transfer',
    other: 'Other',
  }[method] ?? method
}

export default function MemberPortalPage({ supabase, userId, onSignOut, bgMode, onCycleBgMode }) {
  const { brand } = useGymBrand()
  const wordmark = splitBrandName(brand.name)
  const today = localDateISO()
  const [activeTab, setActiveTab] = useState('pass')
  const [member, setMember] = useState(null)
  const [attendance, setAttendance] = useState([])
  const [payments, setPayments] = useState([])
  const [loadState, setLoadState] = useState('loading')
  const [loadError, setLoadError] = useState('')
  const [attendanceError, setAttendanceError] = useState('')
  const [paymentError, setPaymentError] = useState('')
  const [upiSettings, setUpiSettings] = useState(null)
  const [payBusy, setPayBusy] = useState(false)
  const [payMessage, setPayMessage] = useState('')
  const [payError, setPayError] = useState('')
  const [punchBusy, setPunchBusy] = useState(false)
  const [punchMessage, setPunchMessage] = useState('')
  const [punchError, setPunchError] = useState('')
  const [fitnessPlan, setFitnessPlan] = useState(null)
  const [selectedPplDay, setSelectedPplDay] = useState(null)
  const [completedExercises, setCompletedExercises] = useState([])
  const [restTimerSignal, setRestTimerSignal] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  const [showPasswordModal, setShowPasswordModal] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordState, setPasswordState] = useState('idle')
  const [passwordMessage, setPasswordMessage] = useState('')
  const [passwordError, setPasswordError] = useState('')

  async function updatePassword(event) {
    event.preventDefault()
    setPasswordError('')
    setPasswordMessage('')
    if (newPassword.length < 8) {
      setPasswordError('Use a password with at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The passwords do not match.')
      return
    }

    setPasswordState('saving')
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw new Error(error.message)
      setPasswordMessage('Password updated successfully.')
      setNewPassword('')
      setConfirmPassword('')
    } catch (error) {
      setPasswordError(errorText(error, 'Could not update password.'))
    } finally {
      setPasswordState('idle')
    }
  }

  useEffect(() => {
    if (!supabase || !userId) return undefined
    let cancelled = false

    async function loadPortal() {
      setLoadState('loading')
      setLoadError('')
      setAttendanceError('')
      setPaymentError('')

      try {
        const { data: memberRecord, error: memberQueryError } = await supabase
          .from('members')
          .select(MEMBER_COLUMNS)
          .eq('auth_user_id', userId)
          .maybeSingle()

        if (memberQueryError) throw new Error(memberQueryError.message)
        if (!memberRecord) {
          setLoadError('No member record is linked to this login. Ask your gym administrator to link your email.')
          setLoadState('error')
          return
        }
        if (cancelled) return

        setMember(memberRecord)
        setLoadState('ready')

        const [attendanceResult, paymentResult] = await Promise.all([
          supabase
            .from('attendance_records')
            .select('attendance_date,status,check_in_at,check_out_at')
            .eq('member_id', memberRecord.id)
            .order('attendance_date', { ascending: false })
            .limit(HISTORY_LIMIT),
          supabase
            .from('payments')
            .select('receipt_number,amount,payment_date,method,membership_plan,membership_start_date,membership_end_date')
            .eq('member_id', memberRecord.id)
            .order('payment_date', { ascending: false })
            .order('created_at', { ascending: false })
            .limit(HISTORY_LIMIT),
        ])

        if (cancelled) return
        if (attendanceResult.error) setAttendanceError(attendanceResult.error.message)
        else setAttendance(attendanceResult.data ?? [])
        if (paymentResult.error) setPaymentError(paymentResult.error.message)
        else setPayments(paymentResult.data ?? [])
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorText(error, 'Your member profile could not be loaded.'))
          setLoadState('error')
        }
      }
    }

    loadPortal()
    return () => {
      cancelled = true
    }
  }, [supabase, userId, refreshKey])

  useEffect(() => {
    if (!supabase) return undefined
    let cancelled = false
    supabase
      .from('gym_public_settings')
      .select('upi_id,upi_payee_name,razorpay_enabled,razorpay_key_id')
      .eq('id', true)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (cancelled) return
        if (error) {
          const fallback = await supabase
            .from('gym_public_settings')
            .select('upi_id,upi_payee_name')
            .eq('id', true)
            .maybeSingle()
          if (!cancelled && !fallback.error) setUpiSettings(fallback.data)
          return
        }
        setUpiSettings(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [supabase, refreshKey])

  const reloadPortal = useCallback(() => {
    setRefreshKey((current) => current + 1)
  }, [])

  const totalPaidCurrentPlan = member
    ? payments
      .filter(
        (payment) =>
          payment.membership_plan === member.membership_plan &&
          payment.membership_start_date === member.membership_start_date &&
          payment.membership_end_date === member.membership_end_date,
      )
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
    : 0
  const balanceDue = member
    ? member.payment_status === 'paid' && totalPaidCurrentPlan === 0
      ? 0
      : Math.max(Number(member.membership_fees) - totalPaidCurrentPlan, 0)
    : 0
  const hasRazorpay = Boolean(upiSettings?.razorpay_enabled && upiSettings?.razorpay_key_id)
  const attendanceStats = calculateAttendanceStats(attendance, today)
  const photoUrl = member?.photo_path && supabase
    ? supabase.storage.from('member-photos').getPublicUrl(member.photo_path).data?.publicUrl || ''
    : ''

  useEffect(() => {
    if (!supabase || !member?.id) return undefined
    let cancelled = false
    Promise.all([
      supabase
        .from('member_fitness_plans')
        .select('goal,split_name,workout_days,diet_notes,coach_tip')
        .eq('member_id', member.id)
        .maybeSingle(),
      supabase
        .from('member_workout_logs')
        .select('completed_keys')
        .eq('member_id', member.id)
        .eq('log_date', today)
        .maybeSingle(),
    ])
      .then(([planRes, logRes]) => {
        if (cancelled) return
        if (!planRes.error && planRes.data) setFitnessPlan(planRes.data)
        if (!logRes.error && Array.isArray(logRes.data?.completed_keys)) {
          setCompletedExercises(logRes.data.completed_keys)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [supabase, member?.id, today])

  async function toggleExercise(key) {
    if (!supabase || !member?.id) return
    const next = completedExercises.includes(key)
      ? completedExercises.filter((item) => item !== key)
      : [...completedExercises, key]
    if (!completedExercises.includes(key)) {
      setRestTimerSignal((s) => s + 1)
    }
    setCompletedExercises(next)
    await supabase
      .from('member_workout_logs')
      .upsert(
        {
          member_id: member.id,
          log_date: today,
          completed_keys: next,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'member_id,log_date' },
      )
  }

  async function payDueWithRazorpay() {
    if (!supabase || !member || balanceDue <= 0) return
    setPayBusy(true)
    setPayError('')
    setPayMessage('')
    try {
      const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
        body: {
          orderType: 'member_dues',
          memberId: member.id,
          amount: Number(balanceDue.toFixed(2)),
        },
      })
      if (error) throw new Error(error.message || 'Could not start Razorpay payment.')
      if (!data?.orderId || !data?.keyId) {
        throw new Error(data?.error || 'Payment order details were incomplete.')
      }

      const Razorpay = await loadRazorpayCheckoutScript()
      const checkout = new Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || 'INR',
        name: upiSettings?.upi_payee_name || brand.name,
        description: `Roll #${member.roll_number} - ${member.membership_plan}`,
        order_id: data.orderId,
        prefill: {
          name: member.full_name,
          email: member.email || '',
          contact: member.phone_number,
        },
        theme: { color: '#0d9488' },
        handler() {
          setPayMessage('Payment received! Your GPay / UPI receipt will auto-update shortly.')
          setTimeout(reloadPortal, 2500)
        },
      })
      checkout.open()
    } catch (error) {
      setPayError(errorText(error, 'Could not launch GPay / UPI checkout.'))
    } finally {
      setPayBusy(false)
    }
  }

  const status = member ? getMembershipStatus(member, today) : null
  const isOverrideUnlocked = Boolean(member?.expiry_override_allowed)
  const isPortalLocked = Boolean(member && status === 'expired' && !isOverrideUnlocked)
  const remainingDays = member ? daysUntil(member.membership_end_date, today) : 0
  const todayRecord = attendance.find((record) => record.attendance_date === today) || null
  const todayPunchStatus = todayRecord ? getAttendancePunchStatus(todayRecord) : null

  async function handlePortalPunch() {
    if (!supabase || !member?.roll_number) return
    setPunchBusy(true)
    setPunchError('')
    setPunchMessage('')
    try {
      const { data, error } = await supabase.rpc('public_attendance_check_in', {
        p_identifier: String(member.roll_number),
      })
      if (error) {
        throw new Error(error.message)
      }
      const action = data?.action || data?.status
      if (action === 'punched_in') {
        playUiSound('success')
        setPunchMessage(`Punched in at ${formatAttendanceTime(data.check_in_at)}! Have a great workout.`)
      } else if (action === 'punched_out') {
        playUiSound('success')
        setPunchMessage(
          `Punched out at ${formatAttendanceTime(data.check_out_at)} · Workout: ${formatDurationMinutes(data.duration_minutes)}.`,
        )
      } else if (action === 'already_punched_out') {
        setPunchMessage('Today’s check-in and check-out are already completed.')
      } else if (action === 'membership_expired') {
        playUiSound('error')
        setPunchError('Your membership has expired. Renew in the Payments tab to mark attendance.')
      } else if (action === 'membership_not_started') {
        setPunchError('Your membership has not started yet.')
      } else if (action === 'rate_limited') {
        setPunchError('Too many check-in attempts. Please wait a few minutes and try again.')
      } else if (action === 'already_marked') {
        setPunchMessage('Today’s attendance has already been marked.')
      } else {
        setPunchError('Attendance could not be recorded. Please try again or use the gym QR desk.')
      }
      reloadPortal()
    } catch (err) {
      setPunchError(errorText(err, 'Could not mark attendance.'))
    } finally {
      setPunchBusy(false)
    }
  }

  function renderPunchCard() {
    const canPunch = status === 'active' || status === 'expiring-soon' || isOverrideUnlocked
    const isPunchedIn = todayPunchStatus === 'punched-in'
    const isDone = todayPunchStatus === 'punched-out'

    return (
      <section
        className="panel"
        aria-label="Daily attendance punch"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          flexWrap: 'wrap',
          borderColor: isPunchedIn ? 'rgb(34 197 94 / 45%)' : 'rgb(20 184 166 / 38%)',
          background: isPunchedIn
            ? 'linear-gradient(135deg, rgb(34 197 94 / 10%), transparent 60%), var(--color-panel)'
            : 'linear-gradient(135deg, rgb(13 148 136 / 12%), transparent 60%), var(--color-panel)',
        }}
      >
        <div style={{ display: 'grid', gap: 4, minWidth: 200 }}>
          <p className="panel-kicker" style={{ margin: 0 }}>
            Today&apos;s Attendance · {formatDate(today)}
          </p>
          <h2 style={{ margin: 0, fontSize: 16 }}>
            {isDone
              ? 'Workout Completed Today'
              : isPunchedIn
                ? `Currently Punched In · ${formatAttendanceTime(todayRecord?.check_in_at)}`
                : 'Ready to train? Punch in!'}
          </h2>
          {isDone && (
            <small style={{ color: 'var(--color-secondary)', fontSize: 10 }}>
              In: {formatAttendanceTime(todayRecord?.check_in_at)} · Out: {formatAttendanceTime(todayRecord?.check_out_at)} ·{' '}
              {formatDurationMinutes(getAttendanceDurationMinutes(todayRecord?.check_in_at, todayRecord?.check_out_at))}
            </small>
          )}
          {punchMessage && (
            <small style={{ color: '#86efac', fontSize: 10, fontWeight: 600 }} role="status">{punchMessage}</small>
          )}
          {punchError && (
            <small style={{ color: '#fda4af', fontSize: 10, fontWeight: 600 }} role="alert">{punchError}</small>
          )}
        </div>

        {isDone ? (
          <span className="smart-live-pill tone-quiet">Completed Today</span>
        ) : (
          <button
            className={isPunchedIn ? 'secondary-button' : 'primary-button'}
            disabled={punchBusy || !canPunch}
            onClick={handlePortalPunch}
            type="button"
            style={{ minHeight: 42, padding: '0 18px' }}
          >
            {isPunchedIn ? <LogOut size={15} aria-hidden="true" /> : <LogIn size={15} aria-hidden="true" />}
            {punchBusy
              ? 'Marking…'
              : isPunchedIn
                ? 'Punch Out'
                : 'Punch In Now'}
          </button>
        )}
      </section>
    )
  }

  const portalTabs = [
    { id: 'pass', label: 'My Pass', short: 'Pass', icon: UserRound },
    { id: 'profile', label: `Profile (${attendanceStats.points} pts)`, short: 'Profile', icon: Sparkles },
    { id: 'attendance', label: 'Attendance', short: 'Check-in', icon: CalendarDays },
    { id: 'payments', label: balanceDue > 0 ? `Payments (${formatCurrency(balanceDue)})` : 'Payments', short: 'Pay', icon: WalletCards },
    { id: 'fitness', label: 'Workout', short: 'Workout', icon: Activity },
  ]

  return (
    <div className="mp-shell">
      <header className="mp-topbar">
        <a className="mp-brand" href="/" aria-label={`${brand.name} member portal home`}>
          <GymLogo size={36} />
          <span className="mp-brand-copy">
            <strong>{wordmark.primary}<span>{wordmark.accent}</span></strong>
            <small>MEMBER PORTAL</small>
          </span>
        </a>
        <div className="mp-topbar-actions">
          {onCycleBgMode && <BgStyleButton compact mode={bgMode} onCycle={onCycleBgMode} />}
          <SoundToggleButton compact />
          <PushAlertButton memberId={member?.id} supabase={supabase} userId={userId} />
          <InstallAppButton label="Install" />
          <button
            className="secondary-button"
            onClick={() => {
              setPasswordError('')
              setPasswordMessage('')
              setShowPasswordModal(true)
            }}
            type="button"
            aria-label="Change password"
          >
            <KeyRound size={14} aria-hidden="true" />
            <span className="mp-btn-label">Password</span>
          </button>
          <button
            className="secondary-button member-portal-signout"
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
          >
            <LogOut size={14} aria-hidden="true" />
            <span className="mp-btn-label">Sign out</span>
          </button>
        </div>
      </header>

      <main className="mp-content">
        <section className="mp-hero-row" aria-labelledby="member-portal-heading">
          <div>
            <p className="panel-kicker">Your gym space</p>
            <h1 id="member-portal-heading">
              {member ? `Hi, ${member.full_name.split(/\s+/)[0]}` : 'Member portal'}
            </h1>
            <p className="welcome-subtitle">
              {member ? `${attendanceStats.rank.label} · ${attendanceStats.visitsThisMonth} visits this month` : 'Pass, attendance, payments & workout.'}
            </p>
          </div>
          {member && (
            <span className="mp-roll-pill">
              Roll <strong>#{member.roll_number}</strong>
            </span>
          )}
        </section>

        {loadError && (
          <div className="data-notice data-notice-error" role="alert">
            <strong>Member profile unavailable.</strong>
            <span>{loadError}</span>
          </div>
        )}
        {loadState === 'loading' && <p className="table-message">Loading your member portal…</p>}

        {member && isPortalLocked && (
          <section
            className="panel"
            role="alert"
            aria-labelledby="portal-locked-heading"
            style={{
              maxWidth: 560,
              margin: '16px auto',
              padding: 28,
              borderColor: 'rgb(248 113 113 / 42%)',
              background: 'linear-gradient(155deg, rgb(239 68 68 / 10%), transparent 55%), var(--color-panel)',
              display: 'grid',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  display: 'grid',
                  placeItems: 'center',
                  background: 'rgb(239 68 68 / 16%)',
                  border: '1px solid rgb(248 113 113 / 40%)',
                  color: '#fca5a5',
                  flexShrink: 0,
                }}
              >
                <Lock size={20} aria-hidden="true" />
              </span>
              <div>
                <p className="panel-kicker" style={{ margin: 0, color: '#fca5a5' }}>
                  Portal &amp; Attendance Locked
                </p>
                <h2 id="portal-locked-heading" style={{ margin: '2px 0 0', fontSize: 22 }}>
                  Membership Expired
                </h2>
              </div>
            </div>
            <p style={{ margin: 0, color: 'var(--color-secondary)', lineHeight: 1.6, fontSize: 13 }}>
              Hi <strong style={{ color: 'var(--color-cream)' }}>{member.full_name}</strong> (#{member.roll_number}),
              your <strong style={{ color: 'var(--color-cream)' }}>{member.membership_plan}</strong> membership expired on{' '}
              <strong style={{ color: '#fca5a5' }}>{formatDate(member.membership_end_date)}</strong>.
              Portal access and attendance check-in are locked until renewal.
            </p>
            <dl className="member-portal-membership-dates" style={{ margin: 0 }}>
              <div><dt>Plan</dt><dd>{member.membership_plan}</dd></div>
              <div><dt>Expired On</dt><dd>{formatDate(member.membership_end_date)}</dd></div>
              <div><dt>Plan Fee</dt><dd>{formatCurrency(member.membership_fees)}</dd></div>
              <div>
                <dt>Pending Due</dt>
                <dd style={{ color: balanceDue > 0 ? '#fca5a5' : 'var(--color-cream)' }}>
                  {formatCurrency(balanceDue)}
                </dd>
              </div>
            </dl>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <a
                className="primary-button"
                href={`/renew/${encodeURIComponent(member.id)}`}
                style={{ minHeight: 42, padding: '0 20px' }}
              >
                <Zap size={15} aria-hidden="true" />
                Renew Membership Now
              </a>
              <button className="secondary-button" onClick={reloadPortal} type="button">
                <RefreshCw size={14} aria-hidden="true" />
                Refresh Status
              </button>
              <button className="secondary-button" onClick={onSignOut} type="button">
                <LogOut size={14} aria-hidden="true" />
                Sign out
              </button>
            </div>
            <small style={{ color: 'var(--color-muted)', fontSize: 11 }}>
              Paid cash at reception? Ask the gym admin to renew your plan or temporarily unlock your access.
            </small>
          </section>
        )}

        {member && !isPortalLocked && (
          <>
            {status === 'expired' && isOverrideUnlocked && (
              <div
                className="data-notice"
                role="status"
                style={{ borderColor: 'rgb(251 191 36 / 45%)' }}
              >
                <strong>Temporary Admin Access Enabled</strong>
                <span>
                  Your membership expired on {formatDate(member.membership_end_date)}, but admin has unlocked your portal and attendance. Please renew soon.
                </span>
              </div>
            )}
            <nav className="mp-nav-desktop" aria-label="Member portal sections">
              {portalTabs.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`mp-nav-tab${activeTab === id ? ' is-active' : ''}`}
                  onClick={() => setActiveTab(id)}
                  aria-current={activeTab === id ? 'page' : undefined}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>

            {activeTab === 'pass' && (
              <div className="mp-section-stack">
                {renderPunchCard()}
                <section className="mp-pass-grid">
                  <DigitalMemberCard member={member} photoUrl={photoUrl} stats={attendanceStats} status={status} />
                  <article className={`panel mp-membership-card member-portal-membership status-panel-${status}`}>
                    <div className="member-portal-membership-heading">
                      <div>
                        <p className="panel-kicker">Membership</p>
                        <h2>{member.membership_plan}</h2>
                      </div>
                      <span className={`membership-status status-${status}`}>
                        <span className="status-dot" />
                        {statusLabel(status)}
                      </span>
                    </div>
                    <dl className="member-portal-membership-dates">
                      <div><dt>Starts</dt><dd>{formatDate(member.membership_start_date)}</dd></div>
                      <div><dt>Ends</dt><dd>{formatDate(member.membership_end_date)}</dd></div>
                      <div><dt>Fee</dt><dd>{formatCurrency(member.membership_fees)}</dd></div>
                      <div>
                        <dt>Payment</dt>
                        <dd className={`member-portal-payment-state payment-${balanceDue > 0 ? 'pending' : 'paid'}`}>
                          {balanceDue > 0 ? `Due ${formatCurrency(balanceDue)}` : 'Paid'}
                        </dd>
                      </div>
                    </dl>
                    <p className="member-portal-renewal-copy" style={{ margin: 0 }}>
                      <Clock3 size={14} aria-hidden="true" />
                      {status === 'expired'
                        ? 'Expired — renew in Payments tab'
                        : status === 'upcoming'
                          ? `Starts in ${Math.max(0, -remainingDays)} days`
                          : remainingDays === 0
                            ? 'Ends today'
                            : `${remainingDays} days remaining`}
                    </p>
                    {balanceDue > 0 && (
                      <button
                        className="primary-button"
                        onClick={() => setActiveTab('payments')}
                        type="button"
                        style={{ alignSelf: 'flex-start' }}
                      >
                        <Zap size={14} aria-hidden="true" />
                        Pay {formatCurrency(balanceDue)} via GPay / UPI
                      </button>
                    )}
                  </article>
                </section>

                <section className="mp-quick-strip" aria-label="Quick member stats">
                  <button className="mp-quick-tile" onClick={() => setActiveTab('profile')} type="button">
                    <small>Gym Points</small>
                    <strong>{attendanceStats.points}</strong>
                    <span>{attendanceStats.rank.label} →</span>
                  </button>
                  <button className="mp-quick-tile" onClick={() => setActiveTab('profile')} type="button">
                    <small>This Month</small>
                    <strong>{attendanceStats.visitsThisMonth}</strong>
                    <span>days visited →</span>
                  </button>
                  <button className="mp-quick-tile" onClick={() => setActiveTab('attendance')} type="button">
                    <small>Streak</small>
                    <strong>{attendanceStats.currentStreak}d</strong>
                    <span>{attendanceStats.badge.label} →</span>
                  </button>
                </section>
              </div>
            )}

            {activeTab === 'profile' && (
              <MemberProfileSection
                member={member}
                onPhotoUpdated={(nextPath) => {
                  setMember((current) => (current ? { ...current, photo_path: nextPath } : current))
                }}
                photoUrl={photoUrl}
                stats={attendanceStats}
                status={status}
                supabase={supabase}
                today={today}
                userId={userId}
              />
            )}

            {activeTab === 'attendance' && (
              <div style={{ display: 'grid', gap: 14 }}>
                {renderPunchCard()}
                <LiveCrowdMeter supabase={supabase} compact />
                <article className="panel member-history-panel">
                  <div className="member-history-heading">
                    <div>
                      <p className="panel-kicker">Check-ins</p>
                      <h2>Attendance history</h2>
                    </div>
                    <CalendarDays size={17} aria-hidden="true" />
                  </div>
                  {attendanceError && (
                    <div className="data-notice data-notice-error" role="alert">
                      <strong>Attendance history could not be loaded.</strong>
                      <span>{attendanceError}</span>
                    </div>
                  )}
                  <div className="members-table-wrap">
                    <table className="members-table member-history-table">
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Status</th>
                          <th scope="col">In Time</th>
                          <th scope="col">Out Time</th>
                          <th scope="col">Duration</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attendance.map((record) => {
                          const punchStatus = getAttendancePunchStatus(record)
                          return (
                            <tr key={record.attendance_date}>
                              <td>{formatDate(record.attendance_date)}</td>
                              <td>
                                <div className="attendance-status-stack">
                                  <span className={`member-history-status history-${record.status}`}>
                                    {record.status === 'present' ? 'Present' : 'Absent'}
                                  </span>
                                  {punchStatus && (
                                    <span className={`attendance-punch-badge ${punchStatus}`}>
                                      {punchStatus === 'punched-out' ? 'Punched Out' : 'Punched In'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td>{formatAttendanceTime(record.check_in_at)}</td>
                              <td>{formatAttendanceTime(record.check_out_at)}</td>
                              <td>{formatDurationMinutes(getAttendanceDurationMinutes(
                                record.check_in_at,
                                record.check_out_at,
                              ))}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {!attendanceError && attendance.length === 0 && (
                    <p className="table-message">No attendance has been recorded yet.</p>
                  )}
                </article>
                <StreakLeaderboard supabase={supabase} limit={5} />
              </div>
            )}

            {activeTab === 'payments' && (
              <div style={{ display: 'grid', gap: 14 }}>
                {balanceDue > 0 && (
                  <section className="member-portal-pay-panel" aria-labelledby="member-pay-heading">
                    <div className="member-portal-pay-head">
                      <div>
                        <p className="panel-kicker">Pay online · GPay / UPI</p>
                        <h2 id="member-pay-heading">Clear your pending membership fee</h2>
                      </div>
                      <strong className="member-portal-pay-due">{formatCurrency(balanceDue)}</strong>
                    </div>

                    {hasRazorpay && (
                      <div className="member-portal-razorpay-box">
                        <div>
                          <strong>Instant Auto-Verified GPay / UPI</strong>
                          <small>Payment records automatically right after checkout.</small>
                        </div>
                        <button
                          className="primary-button"
                          disabled={payBusy}
                          onClick={payDueWithRazorpay}
                          type="button"
                        >
                          <Zap size={14} aria-hidden="true" />
                          {payBusy ? 'Opening GPay…' : `Pay ${formatCurrency(balanceDue)}`}
                        </button>
                      </div>
                    )}

                    {payError && (
                      <div className="data-notice data-notice-error" role="alert"><strong>{payError}</strong></div>
                    )}
                    {payMessage && (
                      <div className="data-notice settings-success" role="status">
                        <strong>{payMessage}</strong>
                        <button className="secondary-button" onClick={reloadPortal} type="button">
                          <RefreshCw size={12} aria-hidden="true" />
                          Refresh status
                        </button>
                      </div>
                    )}

                    <UpiQrCard
                      amount={balanceDue}
                      heading={`Scan UPI QR to pay ${formatCurrency(balanceDue)}`}
                      note={`Gym Roll ${member.roll_number}`}
                      payeeName={upiSettings?.upi_payee_name}
                      subtitle="Scan with GPay, PhonePe, or Paytm."
                      upiId={upiSettings?.upi_id}
                    />
                  </section>
                )}

                <article className="panel member-history-panel">
                  <div className="member-history-heading">
                    <div>
                      <p className="panel-kicker">Receipts</p>
                      <h2>Payment history</h2>
                    </div>
                    <Receipt size={17} aria-hidden="true" />
                  </div>
                  {paymentError && (
                    <div className="data-notice data-notice-error" role="alert">
                      <strong>Payment history could not be loaded.</strong>
                      <span>{paymentError}</span>
                    </div>
                  )}
                  <div className="members-table-wrap">
                    <table className="members-table member-history-table member-payment-history">
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Receipt</th>
                          <th scope="col">Method</th>
                          <th scope="col">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {payments.map((payment) => (
                          <tr key={payment.receipt_number}>
                            <td>{formatDate(payment.payment_date)}</td>
                            <td>{payment.receipt_number}</td>
                            <td>{paymentMethodLabel(payment.method)}</td>
                            <td className="table-fee">{formatCurrency(payment.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!paymentError && payments.length === 0 && (
                    <p className="table-message">No payments have been recorded yet.</p>
                  )}
                </article>
              </div>
            )}

            {activeTab === 'fitness' && (
              <div style={{ display: 'grid', gap: 14 }}>
                {fitnessPlan && (isPplPlan(fitnessPlan.workout_days) || (Array.isArray(fitnessPlan.workout_days) && fitnessPlan.workout_days.length > 0)) ? (() => {
                  const todayWorkout = getTodayWorkoutForPlan(fitnessPlan.workout_days)
                  const activeKey = todayWorkout.isPpl
                    ? (selectedPplDay || todayWorkout.dayKey)
                    : 'custom'
                  const activeMeta = PPL_DAYS_META.find((d) => d.key === activeKey)
                  const items = todayWorkout.isPpl
                    ? (activeKey === 'rest' ? [] : (Array.isArray(fitnessPlan.workout_days[activeKey]) ? fitnessPlan.workout_days[activeKey] : []))
                    : todayWorkout.exercises
                  const headingLabel = todayWorkout.isPpl
                    ? (activeKey === 'rest' ? 'Rest & Recovery' : `${activeMeta?.label ?? ''} Day`)
                    : todayWorkout.label
                  const musclesLabel = todayWorkout.isPpl
                    ? (activeKey === 'rest' ? 'Active walk · Mobility · Stretch' : activeMeta?.muscles ?? '')
                    : ''
                  const isToday = !todayWorkout.isPpl || activeKey === todayWorkout.dayKey
                  const doneCount = items.filter((item) => completedExercises.includes(`${activeKey}:${item}`)).length
                  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 100
                  const circ = 2 * Math.PI * 26
                  const offset = circ - (pct / 100) * circ
                  return (
                    <section className="panel" aria-labelledby="workout-heading" style={{ display: 'grid', gap: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                        <div>
                          <p className="panel-kicker">
                            {getDayNameInIST()} · {isToday ? 'Auto-Selected Today' : 'Preview'} · {fitnessPlan.goal}
                          </p>
                          <h2 id="workout-heading" style={{ margin: 0 }}>{headingLabel}</h2>
                          {musclesLabel && (
                            <p className="welcome-subtitle" style={{ margin: '3px 0 0', fontSize: 11 }}>{musclesLabel}</p>
                          )}
                        </div>
                        {items.length > 0 && (
                          <div className="fitness-progress-ring" aria-label={`${pct}% completed`}>
                            <svg viewBox="0 0 64 64">
                              <circle cx="32" cy="32" r="26" fill="none" stroke="rgb(242 239 233 / 10%)" strokeWidth="6" />
                              <circle
                                cx="32"
                                cy="32"
                                r="26"
                                fill="none"
                                stroke="#22C55E"
                                strokeWidth="6"
                                strokeLinecap="round"
                                strokeDasharray={circ}
                                strokeDashoffset={offset}
                                style={{ transition: 'stroke-dashoffset 320ms ease' }}
                              />
                            </svg>
                            <span>{pct}%</span>
                          </div>
                        )}
                      </div>

                      {todayWorkout.isPpl && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Push Pull Legs schedule">
                          {PPL_DAYS_META.map((day) => {
                            const selected = activeKey === day.key
                            const isScheduledToday = todayWorkout.dayKey === day.key
                            return (
                              <button
                                key={day.key}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                className={`member-portal-tab${selected ? ' is-active' : ''}`}
                                onClick={() => setSelectedPplDay(day.key)}
                                style={{ minHeight: 32, padding: '0 11px', fontSize: 10 }}
                              >
                                {day.label} ({day.days}){isScheduledToday ? ' · Today' : ''}
                              </button>
                            )
                          })}
                        </div>
                      )}

                      {items.length === 0 ? (
                        <div className="data-notice" style={{ margin: 0 }}>
                          <strong>Sunday Rest & Recovery</strong>
                          <span>Light walk, stretching, hydration, and full sleep so you hit Monday Push Day fresh! Tap a day tab above to preview.</span>
                        </div>
                      ) : (
                        <div className="fitness-checklist">
                          {items.map((item) => {
                            const checkKey = `${activeKey}:${item}`
                            const done = completedExercises.includes(checkKey)
                            return (
                              <label className={`fitness-check-item${done ? ' is-done' : ''}`} key={checkKey}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                  <input
                                    checked={done}
                                    onChange={() => toggleExercise(checkKey)}
                                    type="checkbox"
                                  />
                                  <span style={{ textDecoration: done ? 'line-through' : 'none', color: done ? 'var(--color-secondary)' : 'var(--color-cream)', fontSize: 12 }}>
                                    {item}
                                  </span>
                                </span>
                              </label>
                            )
                          })}
                        </div>
                      )}

                      {fitnessPlan.diet_notes && (
                        <div className="data-notice" style={{ margin: 0 }}>
                          <strong>Diet & Nutrition</strong>
                          <span>{fitnessPlan.diet_notes}</span>
                        </div>
                      )}
                      {fitnessPlan.coach_tip && (
                        <p className="welcome-subtitle" style={{ margin: 0 }}>
                          Coach tip: {fitnessPlan.coach_tip}
                        </p>
                      )}
                    </section>
                  )
                })() : (
                  <section className="panel">
                    <p className="table-message">No workout plan assigned yet. Ask your coach to set one up.</p>
                  </section>
                )}

                <RestTimer autoStartSignal={restTimerSignal} />

                <ProgressTracker supabase={supabase} memberId={member.id} />
              </div>
            )}

            <p className="member-portal-footnote">
              <UserRound size={13} aria-hidden="true" />
              This private portal shows only your own gym records.
            </p>
          </>
        )}
      </main>

      {member && !isPortalLocked && (
        <nav className="mp-nav-mobile" aria-label="Mobile member navigation">
          {portalTabs.map(({ id, short, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`mp-mobile-tab${activeTab === id ? ' is-active' : ''}`}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{short}</span>
            </button>
          ))}
        </nav>
      )}

      {showPasswordModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowPasswordModal(false)
          }}
        >
          <section className="member-dialog" role="dialog" aria-modal="true" aria-labelledby="member-pw-title" style={{ maxWidth: 420 }}>
            <div className="dialog-heading">
              <div>
                <p className="panel-kicker">Account security</p>
                <h2 id="member-pw-title">Change password</h2>
              </div>
              <button aria-label="Close" className="icon-button" onClick={() => setShowPasswordModal(false)} type="button">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <form className="auth-form" onSubmit={updatePassword}>
              <label className="form-field">
                <span>New password</span>
                <input
                  autoComplete="new-password"
                  minLength={8}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                  type="password"
                  value={newPassword}
                />
              </label>
              <label className="form-field">
                <span>Confirm password</span>
                <input
                  autoComplete="new-password"
                  minLength={8}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  required
                  type="password"
                  value={confirmPassword}
                />
              </label>
              {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
              {passwordMessage && <p className="member-portal-password-success" role="status">{passwordMessage}</p>}
              <div className="dialog-actions">
                <button className="secondary-button" onClick={() => setShowPasswordModal(false)} type="button">Close</button>
                <button className="primary-button" disabled={passwordState === 'saving'} type="submit">
                  {passwordState === 'saving' ? 'Saving…' : 'Update password'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
