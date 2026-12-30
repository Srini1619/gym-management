import { useCallback, useEffect, useState } from 'react'
import { Check, CircleAlert, CreditCard, RefreshCw, Save, ShieldCheck, X } from 'lucide-react'
import { formatCurrency, formatDate } from '../lib/membership'
import { normalizeWhatsAppApiPhone } from '../lib/selfRegistration'
import { validateUpiSettings } from '../lib/upi'
import {
  buildGymInvoiceParams,
  isWhatsAppSendSuccessful,
  whatsappFunctionErrorMessage,
} from '../lib/whatsapp'
import '../Modules.css'
import './SettingsPage.css'

const PENDING_REQUEST_COLUMNS =
  'id,full_name,phone_number,email,emergency_contact,preferred_plan,preferred_start_date,amount,transaction_id,message,created_at'

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function isWhatsappFailure(data) {
  return Boolean(
    data?.error ||
    data?.success === false ||
    data?.status === 'failed' ||
    data?.status === 'error' ||
    data?.status === 'pending',
  )
}

export default function SettingsPage({ supabase, userId }) {
  const [upiId, setUpiId] = useState('')
  const [payeeName, setPayeeName] = useState('')
  const [settingsState, setSettingsState] = useState(supabase ? 'loading' : 'unconfigured')
  const [settingsError, setSettingsError] = useState('')
  const [saveState, setSaveState] = useState('idle')
  const [saveMessage, setSaveMessage] = useState('')
  const [requests, setRequests] = useState([])
  const [requestsState, setRequestsState] = useState(supabase ? 'loading' : 'unconfigured')
  const [requestsError, setRequestsError] = useState('')
  const [reviewingId, setReviewingId] = useState('')
  const [reviewMessage, setReviewMessage] = useState('')
  const [reviewError, setReviewError] = useState('')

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
          .select('upi_id,upi_payee_name')
          .eq('id', true)
          .maybeSingle()
        if (error) {
          throw new Error(error.message)
        }
        if (!cancelled) {
          setUpiId(data?.upi_id ?? '')
          setPayeeName(data?.upi_payee_name ?? '')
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
        ? 'UPI payment details saved. They are now available on /join.'
        : 'UPI payment option disabled. Cash requests remain available.')
    } catch (error) {
      setSettingsError(errorText(error, 'UPI payment settings could not be saved.'))
    } finally {
      setSaveState('idle')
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
      const phone = normalizeWhatsAppApiPhone(member.phone_number)
      if (!/^\d{8,15}$/.test(phone)) {
        throw new Error(`Member ${member.roll_number} was enrolled, but the phone number is invalid for WhatsApp.`)
      }

      try {
        const invoice = {
          member,
          plan: { name: member.membership_plan },
          amount_paid: Number(payment.amount),
          plan_amount: Number(payment.amount),
          pending_due: 0,
        }
        const { data: messageResult, error: messageError } = await supabase.functions.invoke(
          'send-whatsapp',
          {
            body: {
              phone,
              templateName: 'gym_invoice',
              languageCode: 'en',
              params: buildGymInvoiceParams(invoice, window.location.origin),
            },
          },
        )
        if (messageError) {
          throw new Error(await whatsappFunctionErrorMessage(messageError))
        }
        if (isWhatsappFailure(messageResult) || !isWhatsAppSendSuccessful(messageResult)) {
          throw new Error(
            typeof messageResult?.message === 'string'
              ? messageResult.message
              : 'The WhatsApp function did not confirm the invoice message.',
          )
        }
        setReviewMessage(
          `Membership #${member.roll_number} is active. Receipt ${payment.receipt_number} was recorded and the invoice was sent.`,
        )
      } catch (error) {
        console.error('UPI membership was activated, but the WhatsApp invoice could not be confirmed:', error)
        setReviewMessage(
          `Membership #${member.roll_number} is active and receipt ${payment.receipt_number} was recorded. WhatsApp invoice could not be confirmed.`,
        )
      }
    } catch (error) {
      setReviewError(errorText(error, 'The UPI request could not be reviewed.'))
    } finally {
      setReviewingId('')
    }
  }

  return (
    <div className="dashboard-content settings-page">
      <section className="welcome-row settings-welcome" aria-labelledby="settings-heading">
        <div>
          <p className="panel-kicker">Gym configuration</p>
          <h1 id="settings-heading">Settings</h1>
          <p className="welcome-subtitle">Manage public payment details and review UPI enrollment claims.</p>
        </div>
      </section>

      <section className="panel settings-panel" aria-labelledby="upi-settings-heading">
        <div className="settings-panel-heading">
          <span className="settings-panel-icon"><CreditCard size={18} aria-hidden="true" /></span>
          <div>
            <p className="panel-kicker">Public payment option</p>
            <h2 id="upi-settings-heading">UPI / GPay Payment Settings</h2>
          </div>
        </div>
        <p className="settings-copy">
          These details appear on the public /join page and QR. Never enter a payment password, PIN, or bank secret here.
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
        <form className="settings-upi-form" onSubmit={saveSettings}>
          <label className="form-field">
            <span>UPI ID</span>
            <input
              autoComplete="off"
              maxLength={320}
              onChange={(event) => {
                setUpiId(event.target.value)
                setSettingsError('')
                setSaveMessage('')
              }}
              placeholder="gym@okaxis"
              spellCheck={false}
              value={upiId}
            />
          </label>
          <label className="form-field">
            <span>Payee name</span>
            <input
              autoComplete="organization"
              maxLength={100}
              onChange={(event) => {
                setPayeeName(event.target.value)
                setSettingsError('')
                setSaveMessage('')
              }}
              placeholder="GYM Management"
              value={payeeName}
            />
          </label>
          <div className="settings-form-actions">
            <small>Clear both fields and save to disable UPI; cash registration remains available.</small>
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
