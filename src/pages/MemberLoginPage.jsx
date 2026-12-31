import { useState } from 'react'
import { ArrowLeft, CheckCircle2, KeyRound, MailCheck, ShieldCheck } from 'lucide-react'
import { useGymBrand } from '../components/useGymBrand'
import GymLogo from '../components/GymLogo'
import { splitBrandName } from '../lib/brand'
import './MemberLogin.css'

export default function MemberLoginPage({
  supabase,
  session,
  mode = 'signin',
  onSignIn,
  onPasswordCreated,
  onSignOut,
  saving = false,
  authError = '',
}) {
  const { brand } = useGymBrand()
  const wordmark = splitBrandName(brand.name)
  const isSetPassword = mode === 'set-password' && Boolean(session)
  const [activeTab, setActiveTab] = useState(() => (mode === 'activate' ? 'activate' : 'signin'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function handleSignIn(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    try {
      const { error: signInError } = await onSignIn(email.trim(), password)
      if (signInError) {
        setError(signInError.message)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.')
    }
  }

  async function handleActivate(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError('Enter the valid email address you gave the gym.')
      return
    }
    if (!supabase) {
      setError('Database connection is not configured.')
      return
    }

    setBusy(true)
    try {
      const redirectTo = `${window.location.origin}/member-login`
      const { data, error: invokeError } = await supabase.functions.invoke('activate-member-account', {
        body: { email: cleanEmail, redirectTo },
      })
      if (invokeError) {
        // Fallback to standard Supabase reset email if Edge Function is not deployed yet
        const { error: fallbackError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: `${redirectTo}?mode=set-password`,
        })
        if (fallbackError) {
          throw new Error(fallbackError.message || invokeError.message)
        }
        setNotice('Verification link sent! Open your email inbox and click the link to create your password.')
        return
      }
      setNotice(
        data?.message ||
          'If this email is registered with our gym, we sent a verification link. Open it to create your password.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification email.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSetPassword(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Both passwords must match.')
      return
    }
    setBusy(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        throw new Error(updateError.message)
      }
      setNotice('Password created! Opening your member portal…')
      if (onPasswordCreated) {
        setTimeout(onPasswordCreated, 600)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your password.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-layout member-login-layout">
      <section className="auth-card member-login-card" aria-labelledby="member-login-heading">
        <a className="auth-home-link" href="/">
          <ArrowLeft size={14} aria-hidden="true" />
          Back to {brand.name}
        </a>

        <div className="brand-lockup auth-brand">
          <GymLogo size={38} />
          <span className="brand-name">{wordmark.primary}<span>{wordmark.accent}</span></span>
          <p>MEMBER PORTAL</p>
        </div>

        {isSetPassword ? (
          <>
            <div className="auth-copy">
              <p className="panel-kicker">Email verified</p>
              <h1 id="member-login-heading">Create your password.</h1>
              <p>
                Signed in as <strong>{session.user?.email}</strong>. Set a strong password to log in anytime.
              </p>
            </div>
            <form className="auth-form" onSubmit={handleSetPassword}>
              <label className="form-field">
                <span>New password</span>
                <input
                  autoComplete="new-password"
                  autoFocus
                  minLength={8}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Minimum 8 characters"
                  required
                  type="password"
                  value={password}
                />
              </label>
              <label className="form-field">
                <span>Confirm password</span>
                <input
                  autoComplete="new-password"
                  minLength={8}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter password"
                  required
                  type="password"
                  value={confirmPassword}
                />
              </label>
              {error && <p className="form-error" role="alert">{error}</p>}
              {notice && (
                <div className="data-notice member-login-success" role="status">
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>{notice}</span>
                </div>
              )}
              <button className="primary-button auth-submit" disabled={busy} type="submit">
                <KeyRound size={15} aria-hidden="true" />
                {busy ? 'Saving password…' : 'Save password & enter portal'}
              </button>
              <button className="secondary-button" onClick={onSignOut} type="button">
                Cancel & sign out
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="auth-copy">
              <p className="panel-kicker">Members only</p>
              <h1 id="member-login-heading">
                {activeTab === 'signin' ? 'Welcome back.' : 'Verify email & join portal.'}
              </h1>
              <p>
                {activeTab === 'signin'
                  ? 'Sign in with your gym email and password to view your pass, attendance & payments.'
                  : 'First time here or forgot your password? Enter your registered gym email to get a verification link.'}
              </p>
            </div>

            <div className="member-login-tabs" role="tablist" aria-label="Member login mode">
              <button
                aria-selected={activeTab === 'signin'}
                className={activeTab === 'signin' ? 'is-selected' : ''}
                onClick={() => {
                  setActiveTab('signin')
                  setError('')
                  setNotice('')
                }}
                role="tab"
                type="button"
              >
                Sign in
              </button>
              <button
                aria-selected={activeTab === 'activate'}
                className={activeTab === 'activate' ? 'is-selected' : ''}
                onClick={() => {
                  setActiveTab('activate')
                  setError('')
                  setNotice('')
                }}
                role="tab"
                type="button"
              >
                Verify & create password
              </button>
            </div>

            {authError && (
              <div className="data-notice data-notice-error" role="alert">
                <strong>Sign-in failed.</strong>
                <span>{authError}</span>
              </div>
            )}

            {activeTab === 'signin' ? (
              <form className="auth-form" onSubmit={handleSignIn}>
                <label className="form-field">
                  <span>Registered Email</span>
                  <input
                    autoComplete="username"
                    autoFocus
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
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
                    placeholder="Your portal password"
                    required
                    type="password"
                    value={password}
                  />
                </label>
                {error && <p className="form-error" role="alert">{error}</p>}
                <button className="primary-button auth-submit" disabled={saving} type="submit">
                  {saving ? 'Signing in…' : 'Sign in to Member Portal'}
                </button>
                <button
                  className="member-login-link-btn"
                  onClick={() => {
                    setActiveTab('activate')
                    setError('')
                    setNotice('')
                  }}
                  type="button"
                >
                  First time or forgot password? Verify email →
                </button>
              </form>
            ) : (
              <form className="auth-form" onSubmit={handleActivate}>
                <label className="form-field">
                  <span>Your Gym-Registered Email</span>
                  <input
                    autoComplete="email"
                    autoFocus
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    required
                    type="email"
                    value={email}
                  />
                </label>
                <div className="member-login-steps">
                  <span><MailCheck size={14} aria-hidden="true" /> 1. We email a secure verification link</span>
                  <span><ShieldCheck size={14} aria-hidden="true" /> 2. Click the link to verify your email</span>
                  <span><KeyRound size={14} aria-hidden="true" /> 3. Create your own password</span>
                </div>
                {error && <p className="form-error" role="alert">{error}</p>}
                {notice && (
                  <div className="data-notice member-login-success" role="status">
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{notice}</span>
                  </div>
                )}
                <button className="primary-button auth-submit" disabled={busy} type="submit">
                  <MailCheck size={15} aria-hidden="true" />
                  {busy ? 'Sending link…' : 'Send verification link'}
                </button>
              </form>
            )}
          </>
        )}

        <p className="auth-footnote member-login-footer">
          Only active gym members with a registered email can activate portal access.
          <br />
          Gym administrator? <a href="/login">Admin login →</a>
        </p>
      </section>
    </main>
  )
}
