import { useCallback, useEffect, useState } from 'react'
import { Bell, Check, CircleAlert, Copy, CreditCard, Mail, RefreshCw, Save, ShieldCheck, Webhook, X } from 'lucide-react'
import GymBrandSettingsPanel from '../components/GymBrandSettingsPanel'
import UpiQrCard from '../components/UpiQrCard'
import { formatCurrency, formatDate } from '../lib/membership'
import { validateRazorpaySettings, validateUpiSettings } from '../lib/upi'
import { buildInvoiceEmailData } from '../lib/whatsapp'
import '../Modules.css'
import './SettingsPage.css'

const PENDING_REQUEST_COLUMNS =
  'id,full_name,phone_number,email,emergency_contact,preferred_plan,preferred_start_date,amount,transaction_id,message,created_at'

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function getWebhookUrl() {
  const base = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
  return base ? `${base}/functions/razorpay-webhook` : ''
}

export default function SettingsPage({ supabase, userId }) {
  const [upiId, setUpiId] = useState('')
  const [payeeName, setPayeeName] = useState('')
  const [previewAmount, setPreviewAmount] = useState('1')
  const [razorpayEnabled, setRazorpayEnabled] = useState(false)
  const [razorpayKeyId, setRazorpayKeyId] = useState('')
  const [settingsState, setSettingsState] = useState(supabase ? 'loading' : 'unconfigured')
  const [settingsError, setSettingsError] = useState('')
  const [saveState, setSaveState] = useState('idle')
  const [saveMessage, setSaveMessage] = useState('')
  const [razorpayError, setRazorpayError] = useState('')
  const [razorpayMessage, setRazorpayMessage] = useState('')
  const [razorpaySaving, setRazorpaySaving] = useState(false)
  const [webhookCopied, setWebhookCopied] = useState('')
  const [freeTestBusy, setFreeTestBusy] = useState(false)
  const [testEmailTarget, setTestEmailTarget] = useState('')
  const [freeTestMessage, setFreeTestMessage] = useState('')
  const [freeTestError, setFreeTestError] = useState('')
  const [requests, setRequests] = useState([])
  const [requestsState, setRequestsState] = useState(supabase ? 'loading' : 'unconfigured')
  const [requestsError, setRequestsError] = useState('')
  const [reviewingId, setReviewingId] = useState('')
  const [reviewMessage, setReviewMessage] = useState('')
  const [reviewError, setReviewError] = useState('')

  const webhookUrl = getWebhookUrl()

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    async function loadInitialRequests() {
      try {
        const { data, error } = await supabase
          .from('upi_join_requests')
          .select(PENDING_REQUEST_COLUMNS)
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
        if (error) {
          throw new Error(error.message)
        }
        if (!cancelled) {
          setRequests(data ?? [])
          setRequestsError('')
          setRequestsState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setRequestsError(errorText(error, 'Pending UPI requests could not be loaded.'))
          setRequestsState('error')
        }
      }
    }

    loadInitialRequests()
    return () => {
      cancelled = true
    }
  }, [supabase])

  const loadRequests = useCallback(async () => {
    if (!supabase) {
      return
    }

    try {
      const { data, error } = await supabase
        .from('upi_join_requests')
        .select(PENDING_REQUEST_COLUMNS)
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
      if (error) {
        throw new Error(error.message)
      }
      setRequests(data ?? [])
      setRequestsError('')
      setRequestsState('ready')
    } catch (error) {
      setRequestsError(errorText(error, 'Pending UPI requests could not be loaded.'))
      setRequestsState('error')
    }
  }, [supabase])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    async function loadSettings() {
      setSettingsState('loading')
      setSettingsError('')
      try {
        const { data, error } = await supabase
          .from('gym_public_settings')
          .select('upi_id,upi_payee_name,razorpay_enabled,razorpay_key_id')
          .eq('id', true)
          .maybeSingle()

        if (error) {
          // Fallback if migration 000011 has not been applied yet
          const fallback = await supabase
            .from('gym_public_settings')
            .select('upi_id,upi_payee_name')
            .eq('id', true)
            .maybeSingle()
          if (fallback.error) {
            throw new Error(fallback.error.message)
          }
          if (!cancelled) {
            setUpiId(fallback.data?.upi_id ?? '')
            setPayeeName(fallback.data?.upi_payee_name ?? '')
            setRazorpayError('Apply migration 20261230000011_razorpay_upi_automation.sql in Supabase to enable Razorpay settings.')
            setSettingsState('ready')
          }
          return
        }

        if (!cancelled) {
          setUpiId(data?.upi_id ?? '')
          setPayeeName(data?.upi_payee_name ?? '')
          setRazorpayEnabled(Boolean(data?.razorpay_enabled))
          setRazorpayKeyId(data?.razorpay_key_id ?? '')
          setSettingsState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setSettingsError(errorText(error, 'UPI payment settings could not be loaded.'))
          setSettingsState('error')
        }
      }
    }

    loadSettings()
    return () => {
      cancelled = true
    }
  }, [supabase])

  async function saveSettings(event) {
    event.preventDefault()
    setSettingsError('')
    setSaveMessage('')
    const validationError = validateUpiSettings(upiId, payeeName)
    if (validationError) {
      setSettingsError(validationError)
      return
    }
    if (!supabase) {
      setSettingsError('Connect Supabase before saving UPI payment settings.')
      return
    }

    setSaveState('saving')
    try {
      const { error } = await supabase
        .from('gym_public_settings')
        .upsert({
          id: true,
          upi_id: upiId.trim() || null,
          upi_payee_name: payeeName.trim() || null,
          updated_by: userId || null,
        }, { onConflict: 'id' })
      if (error) {
        throw new Error(error.message)
      }
      setUpiId(upiId.trim())
      setPayeeName(payeeName.trim())
      setSaveMessage(upiId.trim()
        ? 'Real UPI ID and custom payee name saved. Scanner is now live on /join, Payments, and Member Portal.'
        : 'UPI payment option disabled. Cash requests remain available.')
    } catch (error) {
      setSettingsError(errorText(error, 'UPI payment settings could not be saved.'))
    } finally {
      setSaveState('idle')
    }
  }

  async function saveRazorpaySettings(event) {
    event.preventDefault()
    setRazorpayError('')
    setRazorpayMessage('')
    const validationError = validateRazorpaySettings(razorpayEnabled, razorpayKeyId)
    if (validationError) {
      setRazorpayError(validationError)
      return
    }
    if (!supabase) {
      setRazorpayError('Connect Supabase before saving Razorpay settings.')
      return
    }

    setRazorpaySaving(true)
    try {
      const cleanKey = razorpayKeyId.trim() || null
      const { error } = await supabase
        .from('gym_public_settings')
        .upsert({
          id: true,
          razorpay_enabled: Boolean(razorpayEnabled && cleanKey),
          razorpay_key_id: cleanKey,
          updated_by: userId || null,
        }, { onConflict: 'id' })
      if (error) {
        throw new Error(error.message)
      }
      setRazorpayKeyId(cleanKey ?? '')
      setRazorpayMessage(
        razorpayEnabled && cleanKey
          ? 'Automatic Razorpay GPay / UPI enabled. Webhook-captured payments will record automatically in Payments.'
          : 'Razorpay auto-capture disabled. Direct UPI QR scanner + manual verification remains available.',
      )
    } catch (error) {
      setRazorpayError(errorText(error, 'Razorpay settings could not be saved. Apply migration 20261230000011_razorpay_upi_automation.sql first.'))
    } finally {
      setRazorpaySaving(false)
    }
  }

  async function copyWebhookUrl() {
    if (!webhookUrl) {
      return
    }
    try {
      await navigator.clipboard.writeText(webhookUrl)
      setWebhookCopied('Copied!')
      setTimeout(() => setWebhookCopied(''), 2000)
    } catch {
      setWebhookCopied('Select and copy manually.')
    }
  }

  async function sendTestEmailAlert() {
    if (!supabase) return
    const target = testEmailTarget.trim()
    if (!target || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(target)) {
      setFreeTestError('Enter your email address to send a test receipt.')
      return
    }
    setFreeTestBusy(true)
    setFreeTestError('')
    setFreeTestMessage('')
    try {
      const { data, error } = await supabase.functions.invoke('send-email-notification', {
        body: { to: target, eventType: 'test_email', data: {} },
      })
      if (error) {
        throw new Error(error.message || 'Could not reach email notification function.')
      }
      if (data?.skipped) {
        setFreeTestError(data.message || 'Set BREVO_API_KEY (no domain needed) or RESEND_API_KEY in Supabase secrets first.')
        return
      }
      setFreeTestMessage(`Test email delivered to ${target} via ${data?.provider || 'email'}! Check your inbox.`)
    } catch (err) {
      setFreeTestError(err instanceof Error ? err.message : 'Test email failed.')
    } finally {
      setFreeTestBusy(false)
    }
  }

  async function reviewRequest(request, approve) {
    const message = approve
      ? `Confirm you verified UTR ${request.transaction_id} in the gym's UPI account and want to enroll ${request.full_name}?`
      : `Decline the UPI request from ${request.full_name}?`
    if (!window.confirm(message)) {
      return
    }
    if (!supabase) {
      setReviewError('Connect Supabase before reviewing payment requests.')
      return
    }

    setReviewingId(request.id)
    setReviewError('')
    setReviewMessage('')
    try {
      const { data, error } = await supabase.rpc('review_upi_join_request', {
        p_request_id: request.id,
        p_approve: approve,
      })
      if (error) {
        throw new Error(error.message)
      }
      if (!data?.status || (approve && (!data.member?.id || !data.payment?.receipt_number))) {
        throw new Error('The database did not return the UPI review result.')
      }
      await loadRequests()

      if (!approve) {
        setReviewMessage(`UPI request ${request.id} was declined.`)
        return
      }

      const member = data.member
      const payment = data.payment
      const recipientEmail = String(member.email || request.email || '').trim()

      // Non-blocking owner alert email
      supabase.functions.invoke('send-email-notification', {
        body: {
          eventType: 'owner_payment_alert',
          data: {
            memberName: member.full_name,
            plan: member.membership_plan,
            amount: Number(payment.amount),
            receiptNumber: payment.receipt_number,
          },
        },
      }).catch(() => {})

      if (!recipientEmail) {
        setReviewMessage(
          `Membership #${member.roll_number} is active and receipt ${payment.receipt_number} was recorded. (No email on file — invoice link is ready in Payments.)`,
        )
        return
      }

      try {
        let invoicePayload = {
          memberName: member.full_name,
          rollNumber: String(member.roll_number),
          plan: member.membership_plan,
          amountPaid: Number(payment.amount),
          planAmount: Number(payment.amount),
          pendingDue: 0,
          receiptNumber: payment.receipt_number,
          invoiceUrl: `${window.location.origin}/invoice/${encodeURIComponent(member.id)}`,
        }
        const { data: invoice } = await supabase.rpc('get_public_invoice', {
          p_member_id: member.id,
        })
        if (invoice?.member) {
          invoicePayload = buildInvoiceEmailData(
            invoice,
            window.location.origin,
            payment.receipt_number,
          )
        }
        const { data: emailResult, error: emailError } = await supabase.functions.invoke(
          'send-email-notification',
          {
            body: {
              to: recipientEmail,
              eventType: 'invoice',
              data: invoicePayload,
            },
          },
        )
        if (emailError) {
          throw new Error(emailError.message)
        }
        if (emailResult?.skipped) {
          setReviewMessage(
            `Membership #${member.roll_number} is active and receipt ${payment.receipt_number} was recorded. Email skipped: ${emailResult.message || 'Configure RESEND_API_KEY.'}`,
          )
          return
        }
        setReviewMessage(
          `Membership #${member.roll_number} is active. Receipt ${payment.receipt_number} was recorded and the 10-field invoice email was sent to ${recipientEmail}.`,
        )
      } catch (error) {
        console.error('UPI membership was activated, but the invoice email could not be confirmed:', error)
        setReviewMessage(
          `Membership #${member.roll_number} is active and receipt ${payment.receipt_number} was recorded. Invoice email could not be confirmed.`,
        )
      }
    } catch (error) {
      setReviewError(errorText(error, 'The UPI request could not be reviewed.'))
    } finally {
      setReviewingId('')
    }
  }

  const parsedPreviewAmount = Number(previewAmount) > 0 ? Number(previewAmount) : 1

  return (
    <div className="dashboard-content settings-page">
      <section className="welcome-row settings-welcome" aria-labelledby="settings-heading">
        <div>
          <p className="panel-kicker">Gym configuration</p>
          <h1 id="settings-heading">Settings</h1>
          <p className="welcome-subtitle">
            Switch gym ownership/branding in 1 second, configure UPI/Razorpay, and manage alerts.
          </p>
        </div>
      </section>

      <GymBrandSettingsPanel supabase={supabase} userId={userId} />

      <section className="panel settings-panel" aria-labelledby="upi-settings-heading">
        <div className="settings-panel-heading">
          <span className="settings-panel-icon"><CreditCard size={18} aria-hidden="true" /></span>
          <div>
            <p className="panel-kicker">Direct UPI scanner</p>
            <h2 id="upi-settings-heading">Real UPI / GPay ID & Custom Name</h2>
          </div>
        </div>
        <p className="settings-copy">
          Your real UPI ID and custom business/payee name appear inside the live GPay/UPI QR scanner on{' '}
          <strong>/join</strong>, <strong>Payments</strong>, and the <strong>Member Portal</strong>.
          Never enter a UPI PIN, password, or bank secret here.
        </p>
        {settingsState === 'error' && (
          <div className="data-notice data-notice-error" role="alert">
            <strong>UPI settings could not be loaded.</strong>
            <span>{settingsError}</span>
            <span>Apply <code>20261230000010_upi_join_requests.sql</code> in Supabase, then refresh.</span>
          </div>
        )}
        {settingsError && settingsState !== 'error' && (
          <div className="data-notice data-notice-error" role="alert"><strong>{settingsError}</strong></div>
        )}
        {saveMessage && <div className="data-notice settings-success" role="status"><strong>{saveMessage}</strong></div>}

        <div className="settings-upi-layout">
          <form className="settings-upi-form" onSubmit={saveSettings}>
            <label className="form-field">
              <span>Real UPI ID (GPay / PhonePe / Bank VPA)</span>
              <input
                autoComplete="off"
                maxLength={320}
                onChange={(event) => {
                  setUpiId(event.target.value)
                  setSettingsError('')
                  setSaveMessage('')
                }}
                placeholder="yourname@okaxis"
                spellCheck={false}
                value={upiId}
              />
            </label>
            <label className="form-field">
              <span>Custom Gym / Payee Name</span>
              <input
                autoComplete="organization"
                maxLength={100}
                onChange={(event) => {
                  setPayeeName(event.target.value)
                  setSettingsError('')
                  setSaveMessage('')
                }}
                placeholder="e.g. Iron Beast Fitness"
                value={payeeName}
              />
            </label>
            <label className="form-field">
              <span>QR Test Amount (₹)</span>
              <input
                min="1"
                onChange={(event) => setPreviewAmount(event.target.value)}
                step="1"
                type="number"
                value={previewAmount}
              />
            </label>
            <div className="settings-form-actions">
              <small>Clear both UPI fields and save to disable direct UPI; cash stays available.</small>
              <button
                className="primary-button"
                disabled={!supabase || saveState === 'saving' || settingsState === 'loading'}
                type="submit"
              >
                <Save size={14} aria-hidden="true" />
                {saveState === 'saving' ? 'Saving…' : 'Save UPI settings'}
              </button>
            </div>
          </form>

          <div className="settings-qr-preview">
            <UpiQrCard
              amount={parsedPreviewAmount}
              compact
              heading="Live UPI Scanner Preview"
              note={`${payeeName.trim() || 'Gym'} Test`}
              payeeName={payeeName.trim()}
              subtitle="Scan with GPay to verify your custom name & real UPI ID."
              upiId={upiId.trim()}
            />
          </div>
        </div>
      </section>

      <section className="panel settings-panel" aria-labelledby="razorpay-settings-heading">
        <div className="settings-panel-heading">
          <span className="settings-panel-icon"><Webhook size={18} aria-hidden="true" /></span>
          <div>
            <p className="panel-kicker">100% Automatic GPay / UPI recording</p>
            <h2 id="razorpay-settings-heading">Razorpay Gateway Automation</h2>
          </div>
          <span className={`settings-status-pill${razorpayEnabled && razorpayKeyId ? ' is-live' : ''}`}>
            {razorpayEnabled && razorpayKeyId ? 'Auto mode ON' : 'Manual UTR mode'}
          </span>
        </div>
        <p className="settings-copy">
          Personal UPI IDs cannot notify web apps automatically. Enable Razorpay so every GPay / PhonePe / UPI
          payment from <strong>/join</strong> and the <strong>Member Portal</strong> is verified by webhook and
          auto-recorded into the <strong>GPay / UPI</strong> section of Payments.
        </p>
        {razorpayError && (
          <div className="data-notice data-notice-error" role="alert"><strong>{razorpayError}</strong></div>
        )}
        {razorpayMessage && (
          <div className="data-notice settings-success" role="status"><strong>{razorpayMessage}</strong></div>
        )}

        <form className="settings-razorpay-form" onSubmit={saveRazorpaySettings}>
          <label className="settings-toggle-field">
            <input
              checked={razorpayEnabled}
              onChange={(event) => {
                setRazorpayEnabled(event.target.checked)
                setRazorpayError('')
                setRazorpayMessage('')
              }}
              type="checkbox"
            />
            <span>Enable automatic Razorpay GPay / UPI checkout and webhook recording</span>
          </label>
          <label className="form-field">
            <span>Razorpay Public Key ID</span>
            <input
              autoComplete="off"
              onChange={(event) => {
                setRazorpayKeyId(event.target.value)
                setRazorpayError('')
                setRazorpayMessage('')
              }}
              placeholder="rzp_live_xxxxxxxxxxxxxx"
              spellCheck={false}
              value={razorpayKeyId}
            />
          </label>
          {webhookUrl && (
            <div className="settings-webhook-box">
              <span>Razorpay Webhook URL (subscribe to <code>payment.captured</code>, <code>order.paid</code>, <code>payment.failed</code>)</span>
              <div className="settings-webhook-row">
                <code>{webhookUrl}</code>
                <button className="secondary-button" onClick={copyWebhookUrl} type="button">
                  <Copy size={13} aria-hidden="true" />
                  {webhookCopied || 'Copy URL'}
                </button>
              </div>
            </div>
          )}
          <div className="settings-verification-note" role="note">
            <CircleAlert size={16} aria-hidden="true" />
            <span>
              Set <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, and{' '}
              <code>RAZORPAY_WEBHOOK_SECRET</code> strictly as Supabase Edge Function secrets (never paste secrets here).
            </span>
          </div>
          <div className="settings-form-actions">
            <small>Deploy <code>create-razorpay-order</code> and <code>razorpay-webhook</code> with <code>--no-verify-jwt</code>.</small>
            <button
              className="primary-button"
              disabled={!supabase || razorpaySaving || settingsState === 'loading'}
              type="submit"
            >
              <Save size={14} aria-hidden="true" />
              {razorpaySaving ? 'Saving…' : 'Save Razorpay settings'}
            </button>
          </div>
        </form>
      </section>

      <section className="panel settings-panel" aria-labelledby="free-alerts-heading">
        <div className="settings-panel-heading">
          <span className="settings-panel-icon"><Bell size={18} aria-hidden="true" /></span>
          <div>
            <p className="panel-kicker">₹0 Forever · Simple & Reliable</p>
            <h2 id="free-alerts-heading">Email & In-App Notifications</h2>
          </div>
          <span className="settings-status-pill is-live">Active</span>
        </div>
        <p className="settings-copy">
          In-app bell notifications work immediately in the Admin top bar. For instant emails to <strong>all gym members</strong> with zero custom domain, add your free <strong>Brevo</strong> API key (300 emails/day free from brevo.com) in Supabase secrets — Resend stays as automatic fallback.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10, marginBottom: 14 }}>
          <div className="settings-webhook-box">
            <strong style={{ color: 'var(--color-cream)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Mail size={13} aria-hidden="true" /> Brevo Email (No Domain Needed)
            </strong>
            <span>Free 300 emails/day from brevo.com using your verified Gmail.</span>
            <code>BREVO_API_KEY</code>
            <code>BREVO_FROM_EMAIL</code>
            <code>ADMIN_ALERT_EMAIL</code>
          </div>
          <div className="settings-webhook-box">
            <strong style={{ color: 'var(--color-cream)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Bell size={13} aria-hidden="true" /> In-App & PWA Push Alerts
            </strong>
            <span>Admin bell icon is live now. Members tap &ldquo;Alerts&rdquo; in Member Portal for lock-screen notifications.</span>
          </div>
        </div>
        {freeTestError && <div className="data-notice data-notice-error" role="alert"><strong>{freeTestError}</strong></div>}
        {freeTestMessage && <div className="data-notice settings-success" role="status"><strong>{freeTestMessage}</strong></div>}
        <div className="settings-form-actions" style={{ flexWrap: 'wrap' }}>
          <input
            aria-label="Test email address"
            type="email"
            placeholder="your-email@gmail.com"
            value={testEmailTarget}
            onChange={(e) => setTestEmailTarget(e.target.value)}
            style={{
              minHeight: 36,
              minWidth: 220,
              padding: '0 10px',
              borderRadius: 6,
              border: '1px solid var(--color-rule)',
              color: 'var(--color-cream)',
              background: 'var(--color-canvas)',
              fontSize: 12,
            }}
          />
          <button
            className="primary-button"
            disabled={!supabase || freeTestBusy}
            onClick={sendTestEmailAlert}
            type="button"
          >
            <Mail size={14} aria-hidden="true" />
            {freeTestBusy ? 'Sending test…' : 'Send Test Email'}
          </button>
        </div>
      </section>

      <section className="panel settings-panel settings-requests-panel" aria-labelledby="upi-requests-heading">
        <div className="settings-panel-heading">
          <span className="settings-panel-icon"><ShieldCheck size={18} aria-hidden="true" /></span>
          <div>
            <p className="panel-kicker">Manual payment verification</p>
            <h2 id="upi-requests-heading">Pending UPI enrollments</h2>
          </div>
          <div className="settings-requests-meta">
            <span className="settings-pending-count">{requests.length} pending</span>
            <button
              className="secondary-button settings-refresh-button"
              disabled={!supabase || requestsState === 'loading' || Boolean(reviewingId)}
              onClick={() => {
                setRequestsState('loading')
                setRequestsError('')
                loadRequests()
              }}
              type="button"
            >
              <RefreshCw size={13} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>
        <div className="settings-verification-note" role="note">
          <CircleAlert size={16} aria-hidden="true" />
          <span>Check that each UTR matches a settled credit in the gym’s UPI account before activating a membership.</span>
        </div>
        {requestsError && (
          <div className="data-notice data-notice-error" role="alert">
            <strong>UPI requests could not be loaded.</strong>
            <span>{requestsError}</span>
            <span>Apply <code>20261230000010_upi_join_requests.sql</code> in Supabase, then refresh.</span>
          </div>
        )}
        {reviewError && <div className="data-notice data-notice-error" role="alert"><strong>{reviewError}</strong></div>}
        {reviewMessage && <div className="data-notice settings-success" role="status"><strong>{reviewMessage}</strong></div>}
        {requestsState === 'loading' ? (
          <p className="settings-empty">Loading UPI requests…</p>
        ) : requestsState === 'ready' && requests.length === 0 ? (
          <p className="settings-empty">No UPI enrollment requests are waiting for verification.</p>
        ) : requestsState === 'ready' ? (
          <div className="settings-request-list">
            {requests.map((request) => (
              <article className="settings-request-card" key={request.id}>
                <div className="settings-request-main">
                  <div className="settings-request-title">
                    <div>
                      <h3>{request.full_name}</h3>
                      <span>{request.phone_number}{request.email ? ` · ${request.email}` : ''}</span>
                    </div>
                    <strong>{formatCurrency(request.amount)}</strong>
                  </div>
                  <dl className="settings-request-details">
                    <div><dt>Plan</dt><dd>{request.preferred_plan}</dd></div>
                    <div><dt>Preferred start</dt><dd>{formatDate(request.preferred_start_date)}</dd></div>
                    <div><dt>UPI UTR</dt><dd className="settings-utr">{request.transaction_id}</dd></div>
                    <div><dt>Submitted</dt><dd>{formatDate(String(request.created_at).slice(0, 10))}</dd></div>
                    {request.emergency_contact && (
                      <div><dt>Emergency contact</dt><dd>{request.emergency_contact}</dd></div>
                    )}
                    {request.message && <div className="settings-request-note"><dt>Notes</dt><dd>{request.message}</dd></div>}
                  </dl>
                </div>
                <div className="settings-request-actions">
                  <button
                    className="primary-button"
                    disabled={Boolean(reviewingId)}
                    onClick={() => reviewRequest(request, true)}
                    type="button"
                  >
                    <Check size={14} aria-hidden="true" />
                    {reviewingId === request.id ? 'Reviewing…' : 'Verify UTR & enroll'}
                  </button>
                  <button
                    className="secondary-button"
                    disabled={Boolean(reviewingId)}
                    onClick={() => reviewRequest(request, false)}
                    type="button"
                  >
                    <X size={14} aria-hidden="true" />
                    Decline
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  )
}
