import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Dumbbell,
  FileSpreadsheet,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  QrCode,
  Settings2,
  TrendingDown,
  UserRound,
  UsersRound,
  WalletCards,
  X,
} from 'lucide-react'
import DashboardPage from './pages/DashboardPage'
import MembersPage from './pages/MembersPage'
import AttendancePage from './pages/AttendancePage'
import CheckInQrPage from './pages/CheckInQrPage'
import MembershipPlansPage from './pages/MembershipPlansPage'
import PaymentsPage from './pages/PaymentsPage'
import ExpiryManagementPage from './pages/ExpiryManagementPage'
import ExcelReportsPage from './pages/ExcelReportsPage'
import ExpensesPage from './pages/ExpensesPage'
import FitnessPlansPage from './pages/FitnessPlansPage'
import MemberInquiriesPage from './pages/MemberInquiriesPage'
import MemberLoginPage from './pages/MemberLoginPage'
import MemberPortalPage from './pages/MemberPortalPage'
import PublicWebsitePage from './pages/PublicWebsitePage'
import PublicCheckInPage from './pages/PublicCheckInPage'
import PublicInvoicePage from './pages/PublicInvoicePage'
import PublicRenewalPage from './pages/PublicRenewalPage'
import RegistrationQrPage from './pages/RegistrationQrPage'
import SettingsPage from './pages/SettingsPage'
import SelfRegistrationPage from './pages/SelfRegistrationPage'
import WhatsAppNotificationsPage from './pages/WhatsAppNotificationsPage'
import AdminNotificationBell from './components/AdminNotificationBell'
import AmbientBackground from './components/AmbientBackground'
import BgStyleButton from './components/BgStyleButton'
import { GymBrandProvider } from './components/GymBrandContext'
import { useGymBrand } from './components/useGymBrand'
import GymLogo from './components/GymLogo'
import KineticPolish from './components/KineticPolish'
import PortalTransition from './components/PortalTransition'
import SoundToggleButton from './components/SoundToggleButton'
import { getSavedBgMode, saveBgMode } from './lib/bgModes'
import { splitBrandName } from './lib/brand'
import { playUiSound } from './lib/soundFx'
import { supabase, supabaseSetupMessage } from './lib/supabase'
import './App.css'
import './Modules.css'

const navigation = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'members', label: 'Members', icon: UsersRound },
  { id: 'inquiries', label: 'Inquiries', icon: Inbox },
  { id: 'registration-qr', label: 'Registration QR', icon: QrCode },
  { id: 'attendance', label: 'Attendance', icon: CalendarDays },
  { id: 'checkin-qr', label: 'Check-in QR', icon: QrCode },
  { id: 'plans', label: 'Membership Plans', icon: Dumbbell },
  { id: 'payments', label: 'Payments', icon: WalletCards },
  { id: 'expenses', label: 'Expenses & Profit', icon: TrendingDown },
  { id: 'expiry', label: 'Expiry Management', icon: Clock3 },
  { id: 'whatsapp', label: 'WhatsApp Alerts', icon: MessageCircle },
  { id: 'reports', label: 'Excel Reports', icon: FileSpreadsheet },
  { id: 'fitness-plans', label: 'Workout & Diet', icon: ClipboardCheck },
  { id: 'portal', label: 'Member Portal', icon: UserRound },
  { id: 'settings', label: 'Settings', icon: Settings2 },
]

function SignInScreen({ authError, onSignIn, saving, supabaseError }) {
  const { brand } = useGymBrand()
  const wordmark = splitBrandName(brand.name)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')
    try {
      const { error } = await onSignIn(email.trim(), password)
      if (error) {
        setFormError(error.message)
      }
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Sign-in failed.')
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-card">
        <a className="auth-home-link" href="/">Back to {brand.name}</a>
        <div className="brand-lockup auth-brand">
          <GymLogo size={34} />
          <span className="brand-name">{wordmark.primary}<span>{wordmark.accent}</span></span>
          <p>ADMIN PORTAL</p>
        </div>
        <div className="auth-copy">
          <p className="panel-kicker">Staff & owner access</p>
          <h1>Admin Sign In.</h1>
          <p>
            Use your gym administrator account to manage members, payments, attendance, and settings.
          </p>
        </div>
        {(authError || supabaseError) && (
          <div className="data-notice data-notice-error" role="alert">
            <strong>{authError ? 'Sign-in failed.' : 'Database setup is incomplete.'}</strong>
            <span>{authError || supabaseError}</span>
          </div>
        )}
        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="form-field">
            <span>Admin Email</span>
            <input
              autoComplete="username"
              autoFocus
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label className="form-field">
            <span>Password</span>
            <input
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={saving}>
            {saving ? 'Signing in…' : 'Sign in as Admin'}
          </button>
        </form>
        <p className="auth-footnote member-login-footer">
          Admin accounts are managed in Supabase; public sign-up is disabled.
          <br />
          Gym member? <a href="/member-login">Member login →</a>
        </p>
      </section>
    </main>
  )
}

function LoadingScreen({ title, message }) {
  const { brand } = useGymBrand()
  return (
    <main className="auth-layout">
      <section className="auth-card auth-loading-card" aria-live="polite" aria-busy="true">
        <div className="auth-loading-emblem" aria-hidden="true">
          <span className="auth-loading-ring" />
          <div className="auth-loading-logo">
            <GymLogo size={38} />
          </div>
        </div>
        <div className="auth-copy auth-loading-copy">
          <p className="panel-kicker">{brand.name}</p>
          <h1>{title}</h1>
          <p>{message}</p>
        </div>
      </section>
    </main>
  )
}

function AccessStatus({ message, onSignOut, title }) {
  return (
    <main className="auth-layout">
      <section className="auth-card access-card">
        <div className="brand-lockup auth-brand">
          <span className="brand-mark"><Dumbbell size={19} aria-hidden="true" /></span>
          <span className="brand-name">GYM<span> MANAGER</span></span>
          <p>ADMIN PORTAL</p>
        </div>
        <div className="auth-copy">
          <p className="panel-kicker">Secure access</p>
          <h1>{title}</h1>
        </div>
        <div className="data-notice data-notice-error" role="alert">
          <strong>Account access is blocked.</strong>
          <span>{message}</span>
        </div>
        <button className="secondary-button" type="button" onClick={onSignOut}>
          <LogOut size={15} aria-hidden="true" /> Sign out
        </button>
      </section>
    </main>
  )
}

function AppShell({ session, onSignOut, supabaseClient, bgMode, onCycleBgMode }) {
  const { brand } = useGymBrand()
  const wordmark = splitBrandName(brand.name)
  const [activePage, setActivePage] = useState('dashboard')
  const [menuOpen, setMenuOpen] = useState(false)
  const [dashboardSearch, setDashboardSearch] = useState('')
  const [renewalMember, setRenewalMember] = useState(null)
  const [enrollmentInquiry, setEnrollmentInquiry] = useState(null)
  const currentPage = navigation.find((item) => item.id === activePage)
  const email = session?.user?.email ?? 'Supabase setup'
  const initials = email
    .split('@')[0]
    .split(/[._-]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')

  function navigate(page) {
    setActivePage(page)
    setMenuOpen(false)
    if (page === 'dashboard') {
      setDashboardSearch('')
    }
  }

  return (
    <div className="app-shell min-h-screen">
      {menuOpen && (
        <button
          className="sidebar-scrim"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside className={`sidebar${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
        <div className="brand-lockup">
          <button
            className="sidebar-close-button"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMenuOpen(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
          <GymLogo size={34} />
          <span className="brand-name">{wordmark.primary}<span>{wordmark.accent}</span></span>
          <p>ADMIN PORTAL</p>
        </div>

        <div className="club-switcher">
          <span className="club-avatar">{brand.name.trim().slice(0, 1).toUpperCase() || 'G'}</span>
          <span className="club-copy">
            <strong>{brand.name}</strong>
            <small>{session ? 'Admin workspace' : 'Database setup needed'}</small>
          </span>
          <Activity size={15} aria-hidden="true" />
        </div>

        <div className="nav-caption">Workspace</div>
        <nav className="primary-nav">
          {navigation.map(({ id, label, icon: Icon }) => {
            const available = [
              'dashboard',
              'members',
              'inquiries',
              'registration-qr',
              'attendance',
              'checkin-qr',
              'plans',
              'payments',
              'expenses',
              'expiry',
              'whatsapp',
              'reports',
              'fitness-plans',
              'portal',
              'settings',
            ].includes(id)
            const active = activePage === id
            return (
              <button
                className={`nav-item${active ? ' active' : ''}`}
                key={id}
                type="button"
                disabled={!available}
                aria-current={active ? 'page' : undefined}
                title={available ? undefined : `${label} is not available yet`}
                onClick={() => available && navigate(id)}
              >
                <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
                {active && <span className="nav-current" aria-hidden="true" />}
              </button>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="sidebar-note-mark"><Activity size={15} aria-hidden="true" /></span>
            <span><strong>Built for the floor</strong><small>Simple tools. Stronger clubs.</small></span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button
            className="mobile-menu-button"
            type="button"
            aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="breadcrumb">
            <span>{brand.name}</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{currentPage?.label}</strong>
          </div>
          <div className="topbar-tools">
            {activePage === 'dashboard' && (
              <label className="search-field">
                <UsersRound size={16} aria-hidden="true" />
                <input
                  aria-label="Search member records"
                  disabled={!supabaseClient}
                  onChange={(event) => {
                    setDashboardSearch(event.target.value)
                    if (event.target.value) {
                      setActivePage('members')
                    }
                  }}
                  placeholder={supabaseClient ? 'Search name, roll, phone, or email' : 'Connect Supabase to search'}
                  type="search"
                  value={dashboardSearch}
                />
              </label>
            )}
            <span className="topbar-divider" />
            <BgStyleButton compact mode={bgMode} onCycle={onCycleBgMode} />
            <SoundToggleButton compact />
            <AdminNotificationBell supabase={supabaseClient} onNavigate={navigate} />
            {session && (
              <button className="sign-out-button" type="button" onClick={onSignOut} aria-label="Sign out">
                <LogOut size={16} aria-hidden="true" />
              </button>
            )}
            <div className="admin-profile">
              <span className="profile-avatar">{initials || 'GY'}</span>
              <span className="admin-name">{email}<small>{session ? 'Club admin' : 'Not connected'}</small></span>
            </div>
          </div>
        </header>

        {activePage === 'dashboard' ? (
          <DashboardPage onNavigate={navigate} supabase={supabaseClient} />
        ) : activePage === 'members' ? (
          <MembersPage
            key={`members-${dashboardSearch}`}
            adminUserId={session?.user?.id}
            initialSearch={dashboardSearch}
            onRegistrationHandled={() => setEnrollmentInquiry(null)}
            onRenewalHandled={setRenewalMember}
            registrationInquiry={enrollmentInquiry}
            renewalMember={renewalMember}
            supabase={supabaseClient}
          />
        ) : activePage === 'inquiries' ? (
          <MemberInquiriesPage
            onEnroll={(inquiry) => {
              setEnrollmentInquiry(inquiry)
              setDashboardSearch('')
              navigate('members')
            }}
            supabase={supabaseClient}
            userId={session?.user?.id}
          />
        ) : activePage === 'registration-qr' ? (
          <RegistrationQrPage supabase={supabaseClient} userId={session?.user?.id} />
        ) : activePage === 'attendance' ? (
          <AttendancePage supabase={supabaseClient} />
        ) : activePage === 'checkin-qr' ? (
          <CheckInQrPage supabase={supabaseClient} />
        ) : activePage === 'plans' ? (
          <MembershipPlansPage supabase={supabaseClient} />
        ) : activePage === 'payments' ? (
          <PaymentsPage supabase={supabaseClient} />
        ) : activePage === 'expenses' ? (
          <ExpensesPage supabase={supabaseClient} userId={session?.user?.id} />
        ) : activePage === 'expiry' ? (
          <ExpiryManagementPage
            onRenew={(member) => {
              setRenewalMember(member)
              setDashboardSearch('')
              navigate('members')
            }}
            supabase={supabaseClient}
          />
        ) : activePage === 'whatsapp' ? (
          <WhatsAppNotificationsPage supabase={supabaseClient} userId={session?.user?.id} />
        ) : activePage === 'fitness-plans' ? (
          <FitnessPlansPage supabase={supabaseClient} userId={session?.user?.id} />
        ) : activePage === 'settings' ? (
          <SettingsPage supabase={supabaseClient} userId={session?.user?.id} />
        ) : activePage === 'portal' ? (
          <div className="dashboard-content portal-admin-page">
            <section className="welcome-row" aria-labelledby="portal-admin-heading">
              <div>
                <p className="panel-kicker">Member access</p>
                <h1 id="portal-admin-heading">Member portal</h1>
                <p className="welcome-subtitle">
                  Members have a private sign-in and can only view their own gym records.
                </p>
              </div>
            </section>
            <section className="panel portal-admin-card">
              <div className="portal-admin-icon"><UserRound size={19} aria-hidden="true" /></div>
              <div>
                <h2>Invite members from their profile</h2>
                <p>
                  Open Members, then use the portal action beside a member with an email address.
                  Supabase sends the invitation; the linked account is restricted by row-level security.
                </p>
                <button
                  className="primary-button"
                  onClick={() => navigate('members')}
                  type="button"
                >
                  Open members
                </button>
              </div>
            </section>
            <p className="member-portal-footnote">
              Member sign-in uses the same secure sign-in page. The account role is checked after authentication;
              members never receive the admin navigation.
            </p>
          </div>
        ) : (
          <ExcelReportsPage supabase={supabaseClient} />
        )}

        {activePage === 'dashboard' && (
          <footer className="dashboard-footer dashboard-content">
            <span><span className="footer-mark"><Dumbbell size={13} aria-hidden="true" /></span>THE ROYAL FITNESS MANAGER</span>
            <span>Dashboard <span className="footer-divider">/</span> Live member records</span>
          </footer>
        )}
      </main>
    </div>
  )
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(Boolean(supabase))
  const [session, setSession] = useState(null)
  const [authError, setAuthError] = useState('')
  const [adminCheck, setAdminCheck] = useState({ userId: null, status: 'checking', error: '' })
  const [authSaving, setAuthSaving] = useState(false)
  const [bgMode, setBgMode] = useState(() => getSavedBgMode())

  const handleCycleBgMode = useCallback((nextMode) => {
    setBgMode(nextMode)
    saveBgMode(nextMode)
  }, [])
  const [pathname, setPathname] = useState(() => window.location.pathname)
  const [searchParams, setSearchParams] = useState(() => window.location.search)
  const [transition, setTransition] = useState({ phase: 'idle', kind: 'join' })
  const transitionTimers = useRef([])
  const adminUserId = session?.user?.id

  const clearTransitionTimers = useCallback(() => {
    transitionTimers.current.forEach((timer) => clearTimeout(timer))
    transitionTimers.current = []
  }, [])

  useEffect(() => () => clearTransitionTimers(), [clearTransitionTimers])

  const triggerPortalNavigate = useCallback((href, nextPathname) => {
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReducedMotion) {
      window.history.pushState({}, '', href)
      setPathname(nextPathname)
      window.scrollTo({ top: 0, behavior: 'auto' })
      return
    }

    const kind =
      nextPathname === '/join'
        ? 'join'
        : nextPathname === '/member-login'
          ? 'member-login'
          : nextPathname === '/login'
            ? 'login'
            : nextPathname === '/check-in'
              ? 'checkin'
              : 'home'

    clearTransitionTimers()
    setTransition({ phase: 'entering', kind })

    const holdTimer = window.setTimeout(() => {
      window.history.pushState({}, '', href)
      const parsedNext = new URL(href, window.location.origin)
      setPathname(parsedNext.pathname)
      setSearchParams(parsedNext.search)
      window.scrollTo({ top: 0, behavior: 'auto' })
      setTransition({ phase: 'holding', kind })
    }, 410)

    const leaveTimer = window.setTimeout(() => {
      setTransition({ phase: 'leaving', kind })
    }, 640)

    const endTimer = window.setTimeout(() => {
      setTransition({ phase: 'idle', kind })
    }, 1150)

    transitionTimers.current = [holdTimer, leaveTimer, endTimer]
  }, [clearTransitionTimers])

  useEffect(() => {
    function handleDocumentClick(event) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      const target = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!target || target.hasAttribute('download') || (target.target && target.target !== '_self')) {
        return
      }
      const rawHref = target.getAttribute('href')
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) {
        return
      }
      let parsed
      try {
        parsed = new URL(target.href, window.location.href)
      } catch {
        return
      }
      if (parsed.origin !== window.location.origin) {
        return
      }
      const animatedRoutes = new Set(['/join', '/login', '/member-login', '/check-in', '/'])
      if (!animatedRoutes.has(parsed.pathname)) {
        return
      }
      const currentFull = `${window.location.pathname}${window.location.search}`
      const nextFull = `${parsed.pathname}${parsed.search}`
      if (currentFull === nextFull) {
        return
      }
      event.preventDefault()
      triggerPortalNavigate(nextFull, parsed.pathname)
    }

    document.addEventListener('click', handleDocumentClick, true)
    return () => document.removeEventListener('click', handleDocumentClick, true)
  }, [triggerPortalNavigate])

  useEffect(() => {
    function handleSoundClick(event) {
      const target = event.target instanceof Element ? event.target : null
      if (!target) return
      const interactive = target.closest(
        'button, a, [role="button"], [role="tab"], input[type="checkbox"], input[type="radio"]',
      )
      if (!interactive || interactive.hasAttribute('disabled')) return
      if (interactive.getAttribute('aria-label')?.includes('sound effects')) return
      const isToggle =
        interactive.getAttribute('role') === 'tab' ||
        interactive.matches('input[type="checkbox"], input[type="radio"]') ||
        interactive.classList.contains('nav-item')
      playUiSound(isToggle ? 'toggle' : 'tap')
    }

    document.addEventListener('click', handleSoundClick, true)
    return () => document.removeEventListener('click', handleSoundClick, true)
  }, [])

  useEffect(() => {
    function updatePathname() {
      setPathname(window.location.pathname)
      setSearchParams(window.location.search)
    }
    window.addEventListener('popstate', updatePathname)
    return () => window.removeEventListener('popstate', updatePathname)
  }, [])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setAuthError('')
      if (!nextSession) {
        setAdminCheck({ userId: null, status: 'checking', error: '' })
      }
    })

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          setAuthError(error.message)
        }
        setSession(data.session)
        setAuthLoading(false)
      })
      .catch((error) => {
        if (!cancelled) {
          setAuthError(error instanceof Error ? error.message : 'The Supabase session could not be read.')
          setAuthLoading(false)
        }
      })

    return () => {
      cancelled = true
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!supabase || !adminUserId) {
      return undefined
    }

    let cancelled = false
    supabase.rpc('is_gym_admin')
      .then(({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          setAdminCheck({ userId: adminUserId, status: 'error', error: error.message })
          return
        }
        if (data) {
          setAdminCheck({ userId: adminUserId, status: 'allowed', error: '' })
          return
        }

        return supabase
          .from('members')
          .select('id')
          .eq('auth_user_id', adminUserId)
          .maybeSingle()
          .then(({ data: member, error: memberError }) => {
            if (cancelled) {
              return
            }
            if (memberError) {
              setAdminCheck({ userId: adminUserId, status: 'error', error: memberError.message })
              return
            }
            setAdminCheck({
              userId: adminUserId,
              status: member ? 'member' : 'denied',
              error: '',
            })
          })
      })
      .catch((error) => {
        if (!cancelled) {
          setAdminCheck({
            userId: adminUserId,
            status: 'error',
            error: error instanceof Error ? error.message : 'Admin access could not be verified.',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [adminUserId])

  async function signIn(email, password) {
    if (!supabase) {
      return { error: new Error(supabaseSetupMessage) }
    }

    setAuthSaving(true)
    try {
      return await supabase.auth.signInWithPassword({ email, password })
    } finally {
      setAuthSaving(false)
    }
  }

  async function signOut() {
    if (!supabase) {
      return
    }
    try {
      const { error } = await supabase.auth.signOut()
      if (error) {
        setAuthError(error.message)
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Sign-out failed.')
    }
  }

  const memberLoginMode = new URLSearchParams(searchParams).get('mode') || 'signin'
  const isMemberSetPasswordFlow =
    pathname === '/member-login' && memberLoginMode === 'set-password' && Boolean(session)

  let view
  if (supabase && authLoading) {
    view = <LoadingScreen title="Opening The Royal Fitness Manager…" message="Checking your session." />
  } else if (pathname === '/join') {
    view = <SelfRegistrationPage supabase={supabase} />
  } else if (pathname === '/check-in') {
    view = <PublicCheckInPage supabase={supabase} />
  } else if (pathname === '/invoice' || pathname.startsWith('/invoice/')) {
    const invoiceId = pathname.match(/^\/invoice\/([^/]+)\/?$/)?.[1] ?? ''
    view = <PublicInvoicePage invoiceId={invoiceId} supabase={supabase} />
  } else if (pathname === '/renew' || pathname.startsWith('/renew/')) {
    const renewMemberId = pathname.match(/^\/renew\/([^/]+)\/?$/)?.[1] ?? ''
    view = <PublicRenewalPage memberId={renewMemberId} supabase={supabase} />
  } else if (isMemberSetPasswordFlow) {
    view = (
      <MemberLoginPage
        authError={authError}
        mode="set-password"
        onPasswordCreated={() => {
          window.history.replaceState({}, '', '/member-login')
          setSearchParams('')
        }}
        onSignIn={signIn}
        onSignOut={signOut}
        saving={authSaving}
        session={session}
        supabase={supabase}
      />
    )
  } else if (!session && pathname === '/member-login') {
    view = (
      <MemberLoginPage
        authError={authError}
        mode={memberLoginMode}
        onSignIn={signIn}
        onSignOut={signOut}
        saving={authSaving}
        session={null}
        supabase={supabase}
      />
    )
  } else {
    const currentAdminStatus =
      adminCheck.userId === adminUserId ? adminCheck.status : 'checking'

    if (supabase && session && currentAdminStatus === 'checking') {
      view = <LoadingScreen title="Loading your portal…" message="Signing you in securely." />
    } else if (supabase && session && currentAdminStatus === 'member') {
      view = (
        <MemberPortalPage
          bgMode={bgMode}
          onCycleBgMode={handleCycleBgMode}
          supabase={supabase}
          userId={adminUserId}
          onSignOut={signOut}
        />
      )
    } else if (supabase && session && currentAdminStatus !== 'allowed') {
      const message =
        currentAdminStatus === 'denied'
          ? 'This account is not linked to a gym member or administrator. Ask your gym administrator to send a portal invitation, or verify the admin account in public.gym_admins.'
          : adminCheck.error || 'The database could not verify administrator access. Check the Supabase migration and try again.'
      view = (
        <AccessStatus
          title={currentAdminStatus === 'denied' ? 'Portal access required.' : 'Account access could not be verified.'}
          message={message}
          onSignOut={signOut}
        />
      )
    } else if (!session && pathname === '/login') {
      view = (
        <SignInScreen
          authError={authError}
          onSignIn={signIn}
          saving={authSaving}
          supabaseError={supabase ? '' : supabaseSetupMessage}
        />
      )
    } else if (!session) {
      view = <PublicWebsitePage supabase={supabase} />
    } else {
      view = (
        <AppShell
          bgMode={bgMode}
          onCycleBgMode={handleCycleBgMode}
          onSignOut={signOut}
          session={session}
          supabaseClient={supabase}
        />
      )
    }
  }

  return (
    <GymBrandProvider supabase={supabase}>
      <AmbientBackground mode={bgMode} />
      <KineticPolish enabled={bgMode !== 'off'} />
      {view}
      <PortalTransition phase={transition.phase} kind={transition.kind} />
    </GymBrandProvider>
  )
}
