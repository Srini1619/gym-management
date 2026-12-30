import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  Activity,
  ArrowDownLeft,
  CalendarDays,
  Check,
  Clock3,
  CreditCard,
  RefreshCw,
  UsersRound,
} from 'lucide-react'
import LiveCrowdMeter from '../components/LiveCrowdMeter'
import StreakLeaderboard from '../components/StreakLeaderboard'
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
import { subscribeToAttendanceChanges } from '../lib/attendanceRealtime'
import { supabaseSetupMessage } from '../lib/supabase'

const emptyMetrics = {
  total_members: 0,
  active_members: 0,
  expiring_soon: 0,
  expired_members: 0,
  upcoming_members: 0,
  pending_fees: 0,
}

const memberColumns =
  'id,full_name,roll_number,membership_plan,membership_start_date,membership_end_date,created_at'

const emptyAttendanceSummary = {
  total_members: 0,
  present_members: 0,
  absent_members: 0,
  unmarked_members: 0,
}

function formatRecentDate(value) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}

function StatusIndicator({ status }) {
  const labels = {
    active: 'Active',
    'expiring-soon': 'Expiring soon',
    expired: 'Expired',
    upcoming: 'Upcoming',
  }

  return (
    <span className={`membership-status status-${status}`}>
      <span className="status-dot" />
      {labels[status]}
    </span>
  )
}

function ChartEmptyState({ icon: Icon, children }) {
  return (
    <div className="chart-empty-state">
      <span><Icon size={17} aria-hidden="true" /></span>
      <p>{children}</p>
    </div>
  )
}

function AnimatedMetric({ value }) {
  const [displayValue, setDisplayValue] = useState('—')
  const source = String(value)
  const target = Number(source.replace(/[^\d.-]/g, ''))
  const shouldAnimate = Number.isFinite(target) &&
    source !== '—' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches

  useEffect(() => {
    if (!shouldAnimate) {
      return undefined
    }

    const isCurrency = source.includes('₹')
    const startedAt = performance.now()
    const duration = 720
    let frameId

    const update = (now) => {
      const progress = Math.min((now - startedAt) / duration, 1)
      const eased = 1 - ((1 - progress) ** 3)
      const current = target * eased
      setDisplayValue(
        isCurrency
          ? formatCurrency(current)
          : Math.round(current).toLocaleString('en-IN'),
      )
      if (progress < 1) {
        frameId = window.requestAnimationFrame(update)
      } else {
        setDisplayValue(source)
      }
    }

    frameId = window.requestAnimationFrame(update)
    return () => window.cancelAnimationFrame(frameId)
  }, [shouldAnimate, source, target])

  return (
    <p className="metric-value" aria-label={source}>
      {shouldAnimate ? displayValue : source}
    </p>
  )
}

export default function DashboardPage({ onNavigate, supabase }) {
  const [metrics, setMetrics] = useState(emptyMetrics)
  const [expiringMembers, setExpiringMembers] = useState([])
  const [recentMembers, setRecentMembers] = useState([])
  const [attendanceSummary, setAttendanceSummary] = useState(emptyAttendanceSummary)
  const [recentAttendance, setRecentAttendance] = useState([])
  const [recentAttendanceError, setRecentAttendanceError] = useState('')
  const [attendanceState, setAttendanceState] = useState(supabase ? 'loading' : 'unconfigured')
  const [attendanceError, setAttendanceError] = useState('')
  const [attendanceRefreshKey, setAttendanceRefreshKey] = useState(0)
  const [attendanceRealtimeStatus, setAttendanceRealtimeStatus] = useState(supabase ? 'connecting' : 'disabled')
  const [paymentSummary, setPaymentSummary] = useState(null)
  const [revenueMonths, setRevenueMonths] = useState([])
  const [paymentState, setPaymentState] = useState(supabase ? 'loading' : 'unconfigured')
  const [paymentError, setPaymentError] = useState('')
  const [loadState, setLoadState] = useState(supabase ? 'loading' : 'unconfigured')
  const [errorMessage, setErrorMessage] = useState('')
  const today = localDateISO()
  const dateLabel = new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${today}T00:00:00`))

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    const refreshAttendance = () => setAttendanceRefreshKey((current) => current + 1)
    return subscribeToAttendanceChanges(
      supabase,
      'dashboard-attendance-live',
      refreshAttendance,
      (status) => {
        if (status === 'SUBSCRIBED') {
          setAttendanceRealtimeStatus('connected')
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setAttendanceRealtimeStatus('fallback')
        }
      },
    )
  }, [supabase])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadDashboard() {
      const [metricsResult, expiringResult, recentResult] = await Promise.all([
        supabase.rpc('get_member_metrics', { p_today: today }),
        supabase
          .from('members')
          .select(memberColumns)
          .lte('membership_end_date', new Date(Date.parse(`${today}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10))
          .gte('membership_end_date', today)
          .lte('membership_start_date', today)
          .order('membership_end_date', { ascending: true })
          .limit(5),
        supabase
          .from('members')
          .select(memberColumns)
          .order('created_at', { ascending: false })
          .limit(4),
      ])

      const failedResult = [metricsResult, expiringResult, recentResult].find(
        (result) => result.error,
      )

      if (failedResult) {
        if (!cancelled) {
          setErrorMessage(failedResult.error.message)
          setLoadState('error')
        }
        return
      }

      if (!cancelled) {
        setMetrics(metricsResult.data?.[0] ?? emptyMetrics)
        setExpiringMembers(expiringResult.data ?? [])
        setRecentMembers(recentResult.data ?? [])
        setLoadState('ready')
      }
    }

    loadDashboard().catch((error) => {
      if (!cancelled) {
        setErrorMessage(error instanceof Error ? error.message : 'The dashboard data could not be loaded.')
        setLoadState('error')
      }
    })

    return () => {
      cancelled = true
    }
  }, [supabase, today])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    async function loadAttendance() {
      try {
        const attendanceQuery = () => supabase
          .from('attendance_records')
          .select('member_id,status,check_in_at,check_out_at,member:members!attendance_records_member_id_fkey(full_name,roll_number)')
          .eq('attendance_date', today)
          .eq('status', 'present')
        const [summaryResult, punchInResult, punchOutResult] = await Promise.all([
          supabase.rpc('get_daily_attendance_summary', { p_attendance_date: today }),
          attendanceQuery()
            .not('check_in_at', 'is', null)
            .is('check_out_at', null)
            .order('check_in_at', { ascending: false })
            .limit(5),
          attendanceQuery()
            .not('check_out_at', 'is', null)
            .order('check_out_at', { ascending: false })
            .limit(5),
        ])

        if (cancelled) {
          return
        }
        if (summaryResult.error) {
          setAttendanceError(summaryResult.error.message)
          setAttendanceState('error')
        } else {
          setAttendanceSummary(summaryResult.data?.[0] ?? emptyAttendanceSummary)
          setAttendanceError('')
          setAttendanceState('ready')
        }
        const failedPunchQuery = [punchInResult, punchOutResult].find((result) => result.error)
        if (failedPunchQuery) {
          setRecentAttendanceError(failedPunchQuery.error.message)
        } else {
          const latestPunches = new Map()
          for (const record of [...(punchInResult.data ?? []), ...(punchOutResult.data ?? [])]) {
            const existingRecord = latestPunches.get(record.member_id)
            const recordActivityAt = record.check_out_at ?? record.check_in_at
            const existingActivityAt = existingRecord?.check_out_at ?? existingRecord?.check_in_at
            if (!existingRecord || Date.parse(recordActivityAt) > Date.parse(existingActivityAt)) {
              latestPunches.set(record.member_id, record)
            }
          }
          setRecentAttendance(
            [...latestPunches.values()]
              .sort((left, right) => {
                const leftActivity = left.check_out_at ?? left.check_in_at
                const rightActivity = right.check_out_at ?? right.check_in_at
                return Date.parse(rightActivity) - Date.parse(leftActivity)
              })
              .slice(0, 5),
          )
          setRecentAttendanceError('')
        }
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof Error
            ? error.message
            : 'Attendance summary could not be loaded.'
          setAttendanceError(message)
          setAttendanceState('error')
          setRecentAttendanceError(message)
        }
      }
    }

    loadAttendance()

    return () => {
      cancelled = true
    }
  }, [supabase, today, attendanceRefreshKey])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadPayments() {
      setPaymentState('loading')
      setPaymentError('')
      try {
        const [summaryResult, revenueResult] = await Promise.all([
          supabase.rpc('get_payment_summary', { p_as_of: today }),
          supabase.rpc('get_monthly_payment_revenue', { p_month_count: 6 }),
        ])
        const failedResult = [summaryResult, revenueResult].find((result) => result.error)
        if (failedResult) {
          throw new Error(failedResult.error.message)
        }
        if (!summaryResult.data?.[0]) {
          throw new Error('The payment summary returned no data.')
        }

        if (!cancelled) {
          setPaymentSummary(summaryResult.data[0])
          setRevenueMonths(revenueResult.data ?? [])
          setPaymentState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setPaymentError(
            error instanceof Error ? error.message : 'Payment records could not be loaded.',
          )
          setPaymentState('error')
        }
      }
    }

    loadPayments()
    return () => {
      cancelled = true
    }
  }, [supabase, today])

  const currentMembers = metrics.active_members + metrics.expiring_soon
  const activeDegrees = metrics.total_members
    ? (metrics.active_members / metrics.total_members) * 360
    : 0
  const expiringDegrees = metrics.total_members
    ? ((metrics.active_members + metrics.expiring_soon) / metrics.total_members) * 360
    : 0
  const expiredDegrees = metrics.total_members
    ? ((metrics.active_members + metrics.expiring_soon + metrics.expired_members) /
        metrics.total_members) *
      360
    : 0
  const statusRingStyle = {
    background:
      metrics.total_members > 0
        ? `conic-gradient(var(--color-green) 0deg ${activeDegrees}deg, var(--color-yellow) ${activeDegrees}deg ${expiringDegrees}deg, var(--color-red) ${expiringDegrees}deg ${expiredDegrees}deg, #626357 ${expiredDegrees}deg 360deg)`
        : '#33342c',
  }
  const currentPercent = metrics.total_members
    ? ((currentMembers / metrics.total_members) * 100).toFixed(1)
    : '0.0'
  const displayValue = (value) =>
    loadState === 'loading' || loadState === 'unconfigured' || loadState === 'error'
      ? '—'
      : value
  const metricFootnote = (label) => {
    if (label === "Today's attendance") {
      return attendanceState === 'ready'
        ? 'Present on today’s register'
        : 'Attendance data unavailable'
    }
    if (label === 'Pending fees') {
      return paymentState === 'ready'
        ? 'Outstanding membership balances'
        : paymentState === 'error'
          ? 'Payment data unavailable'
          : 'Loading payment records'
    }
    if (loadState !== 'ready') {
      return 'Awaiting database connection'
    }
    return 'Calculated from member records'
  }
  const attendanceIndicator = attendanceState === 'ready'
    ? Number(attendanceSummary.present_members) > 0
      ? 'is-connected'
      : 'is-idle'
    : attendanceState === 'error' || attendanceState === 'unconfigured'
      ? 'is-error'
      : 'is-idle'
  const attendanceIndicatorLabel = attendanceState === 'ready'
    ? Number(attendanceSummary.present_members) > 0
      ? 'Check-ins recorded today'
      : 'No check-ins recorded yet'
    : attendanceState === 'error' || attendanceState === 'unconfigured'
      ? 'Attendance connection unavailable'
      : 'Attendance is loading'

  const cards = [
    { label: 'Total members', value: displayValue(metrics.total_members), icon: UsersRound },
    { label: 'Active members', value: displayValue(metrics.active_members), icon: Check, tone: 'green' },
    {
      label: 'Expiring in 7 days',
      value: displayValue(metrics.expiring_soon),
      icon: Clock3,
      tone: 'gold',
    },
    {
      label: 'Expired memberships',
      value: displayValue(metrics.expired_members),
      icon: Activity,
      tone: 'red',
    },
    {
      label: "Today's attendance",
      value: attendanceState === 'ready'
        ? Number(attendanceSummary.present_members).toLocaleString('en-IN')
        : '—',
      icon: CalendarDays,
      tone: 'green',
    },
    {
      label: 'Pending fees',
      value: paymentState === 'ready' ? formatCurrency(paymentSummary.pending_fees) : '—',
      icon: AlertTriangle,
      tone: 'red',
      featured: true,
    },
  ]

  return (
    <div className="dashboard-content">
      <section className="welcome-row" aria-labelledby="dashboard-heading">
        <div>
          <p className="date-line"><CalendarDays size={14} aria-hidden="true" />{dateLabel}</p>
          <h1 id="dashboard-heading">Welcome back.</h1>
          <p className="welcome-subtitle">A clear view of your gym, backed by your member records.</p>
        </div>
        <div className={`preview-label${loadState === 'ready' ? ' connected-label' : ''}`}>
          <span className="preview-dot" />
          {loadState === 'ready' ? 'Supabase connected' : 'Member data'}
          {loadState === 'loading' && <span className="preview-separator">/ Loading</span>}
        </div>
      </section>

      {loadState === 'unconfigured' && (
        <div className="data-notice" role="status">
          <strong>Connect your Supabase project to load live data.</strong>
          <span>{supabaseSetupMessage} Apply the migration in <code>supabase/migrations</code> before signing in.</span>
        </div>
      )}
      {loadState === 'error' && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Dashboard data could not be loaded.</strong>
          <span>{errorMessage}</span>
        </div>
      )}
      {paymentState === 'error' && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Payment totals could not be loaded.</strong>
          <span>{paymentError}</span>
        </div>
      )}

      <section className="metrics-grid" aria-label="Live member summary">
        {cards.map(({ label, value, icon: Icon, tone, featured }) => (
          <article
            className={`metric-card${featured ? ' metric-card-pending' : ''}`}
            key={label}
          >
            <div className="metric-heading">
              <span>
                {label}
                {label === "Today's attendance" && (
                  <i
                    className={`metric-status-dot ${attendanceIndicator}`}
                    title={attendanceIndicatorLabel}
                  />
                )}
              </span>
              <span className={`metric-icon${tone ? ` metric-icon-${tone}` : ''}`}>
                <Icon size={16} aria-hidden="true" />
              </span>
            </div>
            <AnimatedMetric value={value} />
            <p className="metric-footnote">{metricFootnote(label)}</p>
            {featured && (
              <button
                className="metric-quick-action"
                onClick={() => onNavigate('payments')}
                type="button"
              >
                Review balances <ArrowDownLeft size={12} aria-hidden="true" />
              </button>
            )}
          </article>
        ))}
      </section>

      <section className="charts-grid" aria-label="Attendance and revenue">
        <article className="panel attendance-panel">
          <div className="panel-heading">
            <div><p className="panel-kicker">Daily check-ins</p><h2>Attendance</h2></div>
            <div className="dashboard-attendance-controls">
              <span className="panel-period">
                {attendanceState === 'ready'
                  ? `${Number(attendanceSummary.present_members).toLocaleString('en-IN')} present today`
                  : 'Not connected'}
              </span>
              <button
                aria-label="Refresh dashboard attendance"
                className="attendance-refresh-button"
                disabled={!supabase}
                onClick={() => setAttendanceRefreshKey((current) => current + 1)}
                type="button"
              >
                <RefreshCw size={13} aria-hidden="true" />
                Refresh
              </button>
            </div>
          </div>
          <div className="attendance-chart">
            <div className="chart-y-labels" aria-hidden="true">
              <span>{attendanceState === 'ready' ? attendanceSummary.total_members : '—'}</span>
              <span>{attendanceState === 'ready' ? Math.ceil(Number(attendanceSummary.total_members) / 2) : '—'}</span>
              <span>0</span>
            </div>
            <div className={`chart-plot${attendanceState !== 'ready' || Number(attendanceSummary.total_members) === 0 ? ' chart-plot-empty' : ''}`}>
              <div className="chart-gridlines" aria-hidden="true"><span /><span /><span /><span /></div>
              {attendanceState === 'ready' && Number(attendanceSummary.total_members) > 0 ? (
                <div
                  aria-label={`Today: ${attendanceSummary.present_members} present, ${attendanceSummary.absent_members} absent, ${attendanceSummary.unmarked_members} not marked`}
                  className="attendance-bars"
                  role="img"
                >
                  {[
                    { label: 'Present', value: Number(attendanceSummary.present_members), tone: 'present' },
                    { label: 'Absent', value: Number(attendanceSummary.absent_members), tone: 'absent' },
                    { label: 'Not marked', value: Number(attendanceSummary.unmarked_members), tone: 'unmarked' },
                  ].map(({ label, value, tone }) => {
                    const barHeight =
                      `${(value / Number(attendanceSummary.total_members)) * 100}%`
                    return (
                      <div className="attendance-bar-group" key={label}>
                        <div className="attendance-bar-column" style={{ '--bar-height': barHeight }}>
                          <strong>{value}</strong>
                          <span
                            className={`attendance-bar attendance-bar-${tone}`}
                            data-tooltip={`${label}: ${value} members`}
                            style={{ height: barHeight }}
                            title={`${label}: ${value} members`}
                          />
                        </div>
                        <small>{label}</small>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <ChartEmptyState icon={CalendarDays}>
                  {attendanceState === 'ready'
                    ? 'Add members to start taking attendance.'
                    : attendanceState === 'error'
                      ? attendanceError
                      : 'Attendance records will appear here when the module is connected.'}
                </ChartEmptyState>
              )}
            </div>
          </div>
          <div className="chart-foot">
            <span>Daily member check-ins</span>
            <span className="attendance-chart-legend">
              <i className="legend-present" />Present
              <i className="legend-absent" />Absent
              <i className="legend-unmarked" />Not marked
            </span>
          </div>
          {attendanceRealtimeStatus === 'fallback' && (
            <p className="attendance-realtime-notice" role="status">
              Live updates are unavailable. Refresh or return to this tab to reload.
            </p>
          )}
          <section className="dashboard-recent-punches" aria-label="Today's latest member punches">
            <div className="dashboard-recent-punches-heading">
              <strong>Latest punches</strong>
              <span>Today</span>
            </div>
            {recentAttendanceError && (
              <p className="dashboard-recent-punches-error" role="alert">
                Recent punches could not be loaded: {recentAttendanceError}
              </p>
            )}
            {!recentAttendanceError && recentAttendance.map((record, index) => {
              const punchStatus = getAttendancePunchStatus(record)
              return (
                <div className="dashboard-punch-row" key={`${record.member?.roll_number ?? 'member'}-${record.check_in_at ?? index}`}>
                  <div className="dashboard-punch-identity">
                    <span>
                      <strong>{record.member?.full_name ?? 'Member record unavailable'}</strong>
                      <small>{record.member?.roll_number ?? ''}</small>
                    </span>
                    {punchStatus && (
                      <span className={`attendance-punch-badge ${punchStatus}`}>
                        {punchStatus === 'punched-out' ? 'Punched Out' : 'Punched In'}
                      </span>
                    )}
                    <span className={`dashboard-punch-pulse ${punchStatus ?? ''}`} aria-hidden="true">
                      <i /><i /><i /><i /><i />
                    </span>
                  </div>
                  <div className="dashboard-punch-times">
                    <span><small>In Time</small><time>{formatAttendanceTime(record.check_in_at)}</time></span>
                    <span><small>Out Time</small><time>{formatAttendanceTime(record.check_out_at)}</time></span>
                    <span>
                      <small>Duration</small>
                      <time>{formatDurationMinutes(getAttendanceDurationMinutes(
                        record.check_in_at,
                        record.check_out_at,
                      ))}</time>
                    </span>
                  </div>
                </div>
              )
            })}
            {!recentAttendanceError && recentAttendance.length === 0 && (
              <p className="dashboard-recent-punches-empty">No punches recorded today yet.</p>
            )}
          </section>
        </article>

        <article className="panel revenue-panel">
          <div className="panel-heading">
            <div><p className="panel-kicker">Collected payments</p><h2>Revenue</h2></div>
            <span className="panel-period">{paymentState === 'ready' ? 'Last 6 months' : 'Database'}</span>
          </div>
          <div className="revenue-total">
            <strong>{paymentState === 'ready' ? formatCurrency(paymentSummary.monthly_revenue) : '—'}</strong>
            <span>{paymentState === 'ready' ? 'Month to date' : 'Live payment records'}</span>
          </div>
          <div className={`revenue-chart${paymentState !== 'ready' || !revenueMonths.some((month) => Number(month.total_amount) > 0) ? ' revenue-chart-empty' : ''}`}>
            {paymentState === 'ready' && revenueMonths.some((month) => Number(month.total_amount) > 0) ? (
              (() => {
                const maxRevenue = Math.max(...revenueMonths.map((month) => Number(month.total_amount)))
                return revenueMonths.map((month) => {
                  const amount = Number(month.total_amount)
                  const monthLabel = new Intl.DateTimeFormat('en-IN', {
                    month: 'short',
                    timeZone: 'UTC',
                  }).format(new Date(`${month.month_start}T00:00:00Z`))
                  const height = amount > 0 ? Math.max((amount / maxRevenue) * 76, 12) : 0
                  const current = month.month_start.slice(0, 7) === today.slice(0, 7)
                  return (
                    <div className="revenue-column" key={month.month_start} title={`${monthLabel}: ${formatCurrency(amount)}`}>
                      {amount > 0 && <span className="bar-value">{formatCurrency(amount)}</span>}
                      {amount > 0 && (
                        <span
                          className={`revenue-bar${current ? ' current-bar' : ''}`}
                          data-tooltip={`${monthLabel}: ${formatCurrency(amount)}`}
                          style={{ height: `${height}%` }}
                        />
                      )}
                      <span className="bar-label">{monthLabel}</span>
                    </div>
                  )
                })
              })()
            ) : (
              <ChartEmptyState icon={CreditCard}>
                {paymentState === 'error'
                  ? paymentError
                  : paymentState === 'ready'
                    ? 'Recorded payment collections will appear here.'
                    : 'Loading payment records…'}
              </ChartEmptyState>
            )}
          </div>
          <div className="chart-foot">
            <span>Monthly collections</span>
            <span><i className="legend-square" />Revenue</span>
          </div>
        </article>
      </section>

      <section className="details-grid" aria-label="Recent members and membership health">
        <article className="panel activity-panel">
          <div className="panel-heading">
            <div><p className="panel-kicker">Latest member records</p><h2>Recent activity</h2></div>
            <span className="sample-tag live-tag">{loadState === 'ready' ? 'Live' : 'Database'}</span>
          </div>
          <div className="activity-list">
            {recentMembers.map((member) => (
              <div className="activity-row" key={member.id}>
                <span className="activity-icon check-in">
                  <ArrowDownLeft size={16} aria-hidden="true" />
                </span>
                <span className="activity-description">
                  <strong>{member.full_name}</strong>
                  <small>Member added · {member.roll_number}</small>
                </span>
                <time dateTime={member.created_at}>{formatRecentDate(member.created_at)}</time>
              </div>
            ))}
            {loadState === 'ready' && recentMembers.length === 0 && (
              <p className="empty-search">New member records will appear here.</p>
            )}
            {loadState !== 'ready' && (
              <p className="empty-search">Recent member activity is unavailable until the database is connected.</p>
            )}
          </div>
          <div className="panel-footnote">Recent records from your member database.</div>
        </article>

        <article className="panel membership-panel">
          <div className="panel-heading">
            <div><p className="panel-kicker">Membership health</p><h2>Status overview</h2></div>
            <span className="sample-tag live-tag">{loadState === 'ready' ? 'Live' : 'Database'}</span>
          </div>
          <div className="membership-summary">
            <div
              className="status-ring"
              style={statusRingStyle}
              role="img"
              aria-label={
                loadState === 'ready'
                  ? `${currentPercent} percent of memberships are active or expiring soon`
                  : 'Membership status is unavailable until the database is connected'
              }
            >
              <div className="status-ring-center">
                <strong>{loadState === 'ready' ? `${currentPercent}%` : '—'}</strong>
                <span>in date</span>
              </div>
            </div>
            <div className="status-breakdown">
              <div><span className="status-dot active-dot" /><span>Active</span><strong>{displayValue(metrics.active_members)}</strong></div>
              <div><span className="status-dot soon-dot" /><span>Expiring soon</span><strong>{displayValue(metrics.expiring_soon)}</strong></div>
              <div><span className="status-dot expired-dot" /><span>Expired</span><strong>{displayValue(metrics.expired_members)}</strong></div>
              <div><span className="status-dot upcoming-dot" /><span>Upcoming</span><strong>{displayValue(metrics.upcoming_members)}</strong></div>
            </div>
          </div>
          <div className="expiry-heading">
            <span>Memberships ending in 7 days</span>
            <span className="expiry-count">{displayValue(metrics.expiring_soon)}</span>
          </div>
          <div className="expiry-list">
            {expiringMembers.map((member) => (
              <div className="expiry-row" key={member.id}>
                <StatusIndicator status={getMembershipStatus(member, today)} />
                <span className="expiry-member">
                  <strong>{member.full_name}</strong>
                  <small>{member.roll_number} · {member.membership_plan}</small>
                </span>
                <span className="expiry-date">
                  <strong>{formatDate(member.membership_end_date)}</strong>
                  <small>Ends soon</small>
                </span>
              </div>
            ))}
            {loadState === 'ready' && expiringMembers.length === 0 && (
              <p className="empty-search">No memberships are ending in the next 7 days.</p>
            )}
            {loadState !== 'ready' && (
              <p className="empty-search">Expiry details are unavailable until the database is connected.</p>
            )}
          </div>
          <div className="status-key">
            <span><i className="status-dot active-dot" />Active</span>
            <span><i className="status-dot soon-dot" />Expiring soon</span>
            <span><i className="status-dot expired-dot" />Expired</span>
          </div>
        </article>
      </section>

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 14,
          marginTop: 14,
        }}
        aria-label="Live gym floor and streak leaderboard"
      >
        <LiveCrowdMeter supabase={supabase} compact />
        <StreakLeaderboard supabase={supabase} limit={5} />
      </section>
    </div>
  )
}
