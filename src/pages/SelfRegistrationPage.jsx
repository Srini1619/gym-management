import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Copy, Dumbbell, ExternalLink, QrCode } from 'lucide-react'
import QRCode from 'qrcode'
import { useGymBrand } from '../components/useGymBrand'
import GymLogo from '../components/GymLogo'
import { splitBrandName } from '../lib/brand'
import { formatCurrency } from '../lib/membership'
import {
  normalizeWhatsAppPhone,
  validateSelfRegistration,
} from '../lib/selfRegistration'
import {
  buildUpiPaymentUri,
  loadRazorpayCheckoutScript,
  validateUpiTransactionId,
} from '../lib/upi'
import './SelfRegistration.css'

function localDateISO() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDate(value) {
  if (!value) {
    return 'Not provided'
  }
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`))
}

function formatPhone(value) {
  return value || 'Not provided'
}

export default function SelfRegistrationPage({ supabase }) {
  const { brand } = useGymBrand()
  const wordmark = splitBrandName(brand.name)
  const [plans, setPlans] = useState([])
  const [plansState, setPlansState] = useState(supabase ? 'loading' : 'unconfigured')
  const [plansError, setPlansError] = useState('')
  const [preferredPlan, setPreferredPlan] = useState(() => {
    const param = new URLSearchParams(window.location.search).get('plan')
    return param ? param.trim() : ''
  })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [upiSettings, setUpiSettings] = useState(null)
  const [upiSettingsState, setUpiSettingsState] = useState(supabase ? 'loading' : 'unconfigured')
  const [upiSettingsError, setUpiSettingsError] = useState('')
  const [upiQrCode, setUpiQrCode] = useState({ uri: '', dataUrl: '' })
  const [upiQrError, setUpiQrError] = useState({ uri: '', message: '' })
  const [upiCopyMessage, setUpiCopyMessage] = useState('')
  const [transactionId, setTransactionId] = useState('')
  const [submission, setSubmission] = useState(null)
  const [upiSubmission, setUpiSubmission] = useState(null)

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    supabase
      .from('membership_plans')
      .select('id,name,duration_months,price')
      .order('duration_months', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          setPlansError(error.message)
          setPlansState('error')
          return
        }
        setPlans(data ?? [])
        setPlansState('ready')
      })
      .catch((error) => {
        if (!cancelled) {
          setPlansError(error instanceof Error ? error.message : 'Membership plans could not be loaded.')
          setPlansState('error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    supabase
      .from('gym_public_settings')
      .select('upi_id,upi_payee_name,razorpay_enabled,razorpay_key_id')
      .eq('id', true)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          const fallback = await supabase
            .from('gym_public_settings')
            .select('upi_id,upi_payee_name')
            .eq('id', true)
            .maybeSingle()
          if (cancelled) {
            return
          }
          if (fallback.error) {
            setUpiSettingsError(fallback.error.message)
            setUpiSettingsState('unavailable')
            return
          }
          setUpiSettings(fallback.data)
          setUpiSettingsError('')
          setUpiSettingsState('ready')
          return
        }
        setUpiSettings(data)
        setUpiSettingsError('')
        setUpiSettingsState('ready')
      })
      .catch((error) => {
        if (!cancelled) {
          setUpiSettingsError(
            error instanceof Error ? error.message : 'UPI payment settings could not be loaded.',
          )
          setUpiSettingsState('unavailable')
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase])

  const selectedPlan = plans.find((plan) => plan.name === preferredPlan)
  const hasRazorpay = Boolean(upiSettings?.razorpay_enabled && upiSettings?.razorpay_key_id)
  const hasDirectUpi = Boolean(upiSettings?.upi_id && upiSettings?.upi_payee_name)
  const hasUpiSettings = hasRazorpay || hasDirectUpi
  const canUseUpi = hasUpiSettings && Number(selectedPlan?.price) > 0
  let upiPaymentUri = ''
  let upiLinkError = ''
  if (hasDirectUpi && selectedPlan && Number(selectedPlan.price) > 0) {
    try {
      upiPaymentUri = buildUpiPaymentUri(
        upiSettings.upi_id,
        upiSettings.upi_payee_name,
        selectedPlan.price,
      )
    } catch (error) {
      upiLinkError = error instanceof Error ? error.message : 'UPI payment details are invalid.'
    }
  }

  useEffect(() => {
    if (paymentMethod !== 'upi' || !upiPaymentUri) {
      return undefined
    }

    let cancelled = false
    QRCode.toDataURL(upiPaymentUri, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0b1210', light: '#f2efe9' },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setUpiQrCode({ uri: upiPaymentUri, dataUrl })
          setUpiQrError({ uri: '', message: '' })
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setUpiQrError({
            uri: upiPaymentUri,
            message: error instanceof Error ? error.message : 'The UPI QR code could not be generated.',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [paymentMethod, upiPaymentUri])

  async function copyUpiId() {
    if (!upiSettings?.upi_id) {
      return
    }
    setUpiCopyMessage('')
    try {
      await navigator.clipboard.writeText(upiSettings.upi_id)
      setUpiCopyMessage('UPI ID copied.')
    } catch {
      setUpiCopyMessage('Copy is unavailable. Select the UPI ID and copy it manually.')
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')

    const form = event.currentTarget
    const values = new FormData(form)
    if (String(values.get('website_url') ?? '').trim()) {
      setFormError('The request could not be submitted. Please try again.')
      return
    }

    const rawAge = String(values.get('age') ?? '').trim()
    const parsedAge = rawAge ? Number(rawAge) : null
    if (parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 10 || parsedAge > 110)) {
      setFormError('Age must be a whole number between 10 and 110.')
      return
    }
    const rawGender = String(values.get('gender') ?? '').trim()
    const validGender = ['Male', 'Female', 'Other'].includes(rawGender) ? rawGender : null

    const fields = {
      full_name: String(values.get('full_name') ?? '').trim(),
      phone_number: String(values.get('phone_number') ?? '').trim(),
      email: String(values.get('email') ?? '').trim(),
      age: parsedAge,
      gender: validGender,
      emergency_contact: String(values.get('emergency_contact') ?? '').trim(),
      preferred_plan: preferredPlan,
      preferred_start_date: String(values.get('preferred_start_date') ?? ''),
      message: String(values.get('message') ?? '').trim(),
      whatsapp_consent: values.get('whatsapp_consent') === 'on',
    }
    const validationError = validateSelfRegistration(fields, plans)
    if (validationError) {
      setFormError(validationError)
      return
    }
    if (!supabase) {
      setFormError('Online registration is unavailable because the gym database is not connected.')
      return
    }
    if (plansState !== 'ready') {
      setFormError('Membership plans are not ready. Please try again later.')
      return
    }

    const selectedPaymentMethod = String(values.get('payment_method') ?? 'cash')
    if (!['cash', 'upi'].includes(selectedPaymentMethod)) {
      setFormError('Choose Cash at Gym or GPay / UPI.')
      return
    }
    if (selectedPaymentMethod === 'upi') {
      if (!hasUpiSettings) {
        setFormError('GPay / UPI is not configured. Choose Cash at Gym or contact the gym team.')
        return
      }
      if (!selectedPlan || Number(selectedPlan.price) <= 0) {
        setFormError('This plan does not have a payable price. Choose Cash at Gym or contact the team.')
        return
      }
      if (!hasRazorpay) {
        const transactionError = validateUpiTransactionId(values.get('transaction_id'))
        if (transactionError) {
          setFormError(transactionError)
          return
        }
      }
    }

    setSubmitting(true)
    try {
      const phoneNumber = normalizeWhatsAppPhone(fields.phone_number)
      const emergencyContact = fields.emergency_contact
        ? normalizeWhatsAppPhone(fields.emergency_contact)
        : null

      if (selectedPaymentMethod === 'upi' && hasRazorpay) {
        const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
          body: {
            orderType: 'join',
            fullName: fields.full_name,
            phoneNumber,
            email: fields.email || '',
            emergencyContact: emergencyContact || '',
            preferredPlan: fields.preferred_plan,
            preferredStartDate: fields.preferred_start_date,
            message: fields.message || '',
          },
        })
        if (error) {
          throw new Error(error.message || 'Could not start Razorpay checkout.')
        }
        if (!data?.orderId || !data?.keyId) {
          throw new Error(data?.error || 'Payment gateway returned incomplete order details.')
        }

        const Razorpay = await loadRazorpayCheckoutScript()
        await new Promise((resolve) => {
          const checkout = new Razorpay({
            key: data.keyId,
            amount: data.amount,
            currency: data.currency || 'INR',
            name: upiSettings?.upi_payee_name || brand.name,
            description: `${fields.preferred_plan} Membership`,
            order_id: data.orderId,
            prefill: {
              name: fields.full_name,
              email: fields.email || '',
              contact: phoneNumber,
            },
            theme: { color: '#0d9488' },
            modal: {
              ondismiss: resolve,
            },
            handler(response) {
              const paidRupees = Number(data.amountRupees ?? selectedPlan.price)
              supabase.functions.invoke('send-email-notification', {
                body: {
                  eventType: 'owner_join_alert',
                  data: {
                    fullName: fields.full_name,
                    plan: fields.preferred_plan,
                    amount: paidRupees,
                  },
                },
              }).catch(() => {})

              setUpiSubmission({
                ...fields,
                phone_number: phoneNumber,
                emergency_contact: emergencyContact,
                transactionId: response.razorpay_payment_id || data.orderId,
                amount: paidRupees,
                referenceId: data.orderId,
                autoVerified: true,
              })
              window.scrollTo({ top: 0, behavior: 'smooth' })
              resolve()
            },
          })
          checkout.open()
        })
        return
      }

      if (selectedPaymentMethod === 'upi') {
        const utr = String(values.get('transaction_id') ?? '').trim()
        const { data, error } = await supabase.rpc('submit_upi_join_request', {
          p_full_name: fields.full_name,
          p_phone_number: phoneNumber,
          p_email: fields.email || null,
          p_emergency_contact: emergencyContact,
          p_preferred_plan: fields.preferred_plan,
          p_preferred_start_date: fields.preferred_start_date,
          p_transaction_id: utr,
          p_message: fields.message || null,
          p_whatsapp_consent: fields.whatsapp_consent,
        })
        if (error) {
          throw new Error(error.message)
        }
        if (!data?.request_id || !Number.isFinite(Number(data.amount))) {
          throw new Error('The database did not return a UPI verification reference.')
        }

        supabase.functions.invoke('send-email-notification', {
          body: {
            eventType: 'owner_join_alert',
            data: {
              fullName: fields.full_name,
              plan: fields.preferred_plan,
              amount: Number(data.amount),
            },
          },
        }).catch(() => {})

        if (fields.email) {
          supabase.functions.invoke('send-email-notification', {
            body: {
              to: fields.email,
              eventType: 'welcome',
              data: {
                fullName: fields.full_name,
                plan: fields.preferred_plan,
              },
            },
          }).catch(() => {})
        }

        setUpiSubmission({
          ...fields,
          phone_number: phoneNumber,
          emergency_contact: emergencyContact,
          transactionId: utr,
          amount: Number(data.amount),
          referenceId: data.request_id,
        })
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }

      const referenceId = crypto.randomUUID()
      const { error } = await supabase.from('member_inquiries').insert({
        id: referenceId,
        lead_type: 'registration',
        full_name: fields.full_name,
        phone_number: phoneNumber,
        email: fields.email || null,
        age: fields.age,
        gender: fields.gender,
        preferred_plan: fields.preferred_plan,
        preferred_start_date: fields.preferred_start_date,
        emergency_contact: emergencyContact,
        message: fields.message || null,
        whatsapp_consent: fields.whatsapp_consent,
        payment_method: 'cash',
      })
      if (error) {
        throw new Error(error.message)
      }

      // Free ₹0 notifications: instant owner alert email + welcome email to member
      supabase.functions.invoke('send-email-notification', {
        body: {
          eventType: 'owner_join_alert',
          data: {
            fullName: fields.full_name,
            plan: fields.preferred_plan,
          },
        },
      }).catch(() => {})

      if (fields.email) {
        supabase.functions.invoke('send-email-notification', {
          body: {
            to: fields.email,
            eventType: 'welcome',
            data: {
              fullName: fields.full_name,
              plan: fields.preferred_plan,
            },
          },
        }).catch(() => {})
      }

      setSubmission({
        ...fields,
        phone_number: phoneNumber,
        emergency_contact: emergencyContact,
        payment_method: 'cash',
        referenceId,
      })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (error) {
      setFormError(error instanceof Error
        ? error.message
        : 'Your request could not be saved. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const confirmation = submission ?? upiSubmission
  const chosenPlan = plans.find((plan) => plan.name === confirmation?.preferred_plan)

  return (
    <main className="self-registration">
      <header className="join-header">
        <a className="join-brand" href="/" aria-label={`${brand.name} home`}>
          <GymLogo size={32} />
          <span>{wordmark.primary}<span>{wordmark.accent}</span></span>
        </a>
        <a className="join-back-link" href="/">
          <ArrowLeft size={15} aria-hidden="true" />
          Gym home
        </a>
      </header>

      <div className="join-shell">
        <section className="join-intro">
          <div className="join-intro-rule" />
          <p className="join-kicker">At the gym? Start here.</p>
          <h1>
            {submission
              ? 'We’ve got your request.'
              : upiSubmission
                ? 'Payment under review.'
                : <>Your next chapter<br />starts on the floor.</>}
          </h1>
          <p>
            {submission
              ? 'Your details are with our team. Keep this reference handy while we review your preferred plan.'
              : upiSubmission
                ? 'We have your UPI details. Your membership will activate after the team verifies the payment.'
              : 'Share a few details with the team. We’ll review your plan and get back to you.'}
          </p>
          <span className="join-intro-mark" aria-hidden="true"><Dumbbell size={80} strokeWidth={1} /></span>
        </section>

        {submission ? (
          <section className="join-confirmation" aria-labelledby="join-confirmation-title">
            <div className="join-confirm-icon"><Check size={23} aria-hidden="true" /></div>
            <p className="join-kicker">Request received</p>
            <h2 id="join-confirmation-title">Thanks, {submission.full_name.split(/\s+/)[0]}.</h2>
            <div className="join-reference">
              <span>Registration reference</span>
              <strong>{submission.referenceId}</strong>
            </div>
            <dl className="join-summary">
              <div><dt>Phone</dt><dd>{formatPhone(submission.phone_number)}</dd></div>
              <div><dt>Plan</dt><dd>{chosenPlan?.name ?? submission.preferred_plan}</dd></div>
              <div><dt>Preferred start</dt><dd>{formatDate(submission.preferred_start_date)}</dd></div>
              {submission.email && <div><dt>Email</dt><dd>{submission.email}</dd></div>}
              {submission.emergency_contact && (
                <div><dt>Emergency contact</dt><dd>{submission.emergency_contact}</dd></div>
              )}
              {submission.message && <div><dt>Notes</dt><dd>{submission.message}</dd></div>}
              {chosenPlan && (
                <div>
                  <dt>Current plan price</dt>
                  <dd>{Number(chosenPlan.price) > 0 ? formatCurrency(chosenPlan.price) : 'Ask at the gym'}</dd>
                </div>
              )}
            </dl>
            <p className="join-review-note">
              This is a request only. Your membership begins after the gym team reviews and enrolls you.
            </p>
            <a className="join-secondary-button" href="/">Return to gym website</a>
          </section>
        ) : upiSubmission ? (
          <section className="join-confirmation" aria-labelledby="join-upi-confirmation-title">
            <div className="join-confirm-icon join-confirm-icon-pending"><Check size={23} aria-hidden="true" /></div>
            <p className="join-kicker">{upiSubmission.autoVerified ? 'Payment received' : 'UPI payment submitted'}</p>
            <h2 id="join-upi-confirmation-title">Thanks, {upiSubmission.full_name.split(/\s+/)[0]}.</h2>
            <div className="join-reference">
              <span>{upiSubmission.autoVerified ? 'Order reference' : 'UPI verification reference'}</span>
              <strong>{upiSubmission.referenceId}</strong>
            </div>
            <dl className="join-summary">
              <div><dt>Phone</dt><dd>{formatPhone(upiSubmission.phone_number)}</dd></div>
              <div><dt>Plan</dt><dd>{chosenPlan?.name ?? upiSubmission.preferred_plan}</dd></div>
              <div><dt>Amount {upiSubmission.autoVerified ? 'paid' : 'submitted'}</dt><dd>{formatCurrency(upiSubmission.amount)}</dd></div>
              <div><dt>{upiSubmission.autoVerified ? 'Payment ID' : 'UPI transaction ID / UTR'}</dt><dd>{upiSubmission.transactionId}</dd></div>
              <div><dt>Preferred start</dt><dd>{formatDate(upiSubmission.preferred_start_date)}</dd></div>
            </dl>
            <p className="join-review-note">
              {upiSubmission.autoVerified
                ? 'Your GPay / UPI payment was received via Razorpay. Your membership and payment receipt are recorded automatically once the webhook confirms.'
                : 'Membership activation is pending manual payment verification. We’ll send your invoice and roll number after the gym team confirms the UTR.'}
            </p>
            <a className="join-secondary-button" href="/">Return to gym website</a>
          </section>
        ) : (
          <section className="join-form-panel" aria-labelledby="join-form-title">
            <div className="join-form-heading">
              <div>
                <p className="join-kicker">New member request</p>
                <h2 id="join-form-title">Tell us about you</h2>
              </div>
              <span>01 / REQUEST</span>
            </div>

            {!supabase && (
              <div className="join-form-message join-form-error" role="alert">
                Online registration is unavailable until the gym database is connected.
              </div>
            )}
            {plansState === 'error' && (
              <div className="join-form-message join-form-error" role="alert">
                Membership plans could not be loaded. {plansError}
              </div>
            )}
            {plansState === 'ready' && plans.length === 0 && (
              <div className="join-form-message join-form-error" role="alert">
                There are no public membership plans yet. Please ask the team at reception.
              </div>
            )}

            <form className="join-form" onSubmit={handleSubmit} noValidate>
              <label className="join-field join-field-wide">
                <span>Full name</span>
                <input
                  autoComplete="name"
                  maxLength={120}
                  minLength={2}
                  name="full_name"
                  placeholder="Your name"
                  required
                />
              </label>
              <label className="join-field">
                <span>WhatsApp number</span>
                <input
                  autoComplete="tel"
                  defaultValue="+91 "
                  inputMode="tel"
                  maxLength={30}
                  name="phone_number"
                  placeholder="+91 98765 43210"
                  required
                  type="tel"
                />
                <small>Include country code. We’ll send one request confirmation.</small>
              </label>
              <label className="join-field">
                <span>Email <small>Optional</small></span>
                <input
                  autoComplete="email"
                  maxLength={254}
                  name="email"
                  placeholder="you@example.com"
                  type="email"
                />
              </label>
              <label className="join-field">
                <span>Age <small>Optional</small></span>
                <input
                  inputMode="numeric"
                  max={110}
                  min={10}
                  name="age"
                  placeholder="e.g. 24"
                  step={1}
                  type="number"
                />
              </label>
              <label className="join-field">
                <span>Gender <small>Optional</small></span>
                <select defaultValue="" name="gender">
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </label>
              <label className="join-field">
                <span>Preferred plan</span>
                <select
                  disabled={plansState !== 'ready' || plans.length === 0}
                  onChange={(event) => {
                    const nextPlanName = event.target.value
                    const nextPlan = plans.find((plan) => plan.name === nextPlanName)
                    setPreferredPlan(nextPlanName)
                    if (paymentMethod === 'upi' && (!nextPlan || Number(nextPlan.price) <= 0)) {
                      setPaymentMethod('cash')
                      setTransactionId('')
                    }
                  }}
                  required
                  value={preferredPlan}
                >
                  <option value="">
                    {plansState === 'loading' ? 'Loading plans…' : 'Choose a plan'}
                  </option>
                  {plans.map((plan) => (
                    <option key={plan.id} value={plan.name}>
                      {plan.name} · {Number(plan.price) > 0 ? formatCurrency(plan.price) : 'Ask at the gym'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="join-field">
                <span>Preferred start date</span>
                <input
                  defaultValue={localDateISO()}
                  min={localDateISO()}
                  name="preferred_start_date"
                  required
                  type="date"
                />
              </label>
              <label className="join-field">
                <span>Emergency contact <small>Optional</small></span>
                <input
                  autoComplete="tel"
                  inputMode="tel"
                  maxLength={30}
                  name="emergency_contact"
                  placeholder="+91 98765 43210"
                  type="tel"
                />
              </label>
              <label className="join-field join-field-wide">
                <span>Anything we should know? <small>Optional</small></span>
                <textarea
                  maxLength={2000}
                  name="message"
                  placeholder="Goals, questions, or a note for the team."
                  rows={3}
                />
              </label>
              <fieldset className="join-payment-methods join-field-wide">
                <legend>Payment method</legend>
                <div className="join-payment-options">
                  <label className={`join-payment-option${paymentMethod === 'upi' ? ' is-selected' : ''}${canUseUpi ? '' : ' is-disabled'}`}>
                    <input
                      checked={paymentMethod === 'upi'}
                      disabled={!canUseUpi}
                      name="payment_method"
                      onChange={() => {
                        setPaymentMethod('upi')
                        setFormError('')
                      }}
                      type="radio"
                      value="upi"
                    />
                    <span>
                      <strong>GPay / UPI</strong>
                      <small>Pay now · activation after verification</small>
                    </span>
                  </label>
                  <label className={`join-payment-option${paymentMethod === 'cash' ? ' is-selected' : ''}`}>
                    <input
                      checked={paymentMethod === 'cash'}
                      name="payment_method"
                      onChange={() => {
                        setPaymentMethod('cash')
                        setFormError('')
                      }}
                      type="radio"
                      value="cash"
                    />
                    <span>
                      <strong>Cash at Gym</strong>
                      <small>Request approval from the team</small>
                    </span>
                  </label>
                </div>
                {!hasUpiSettings && (
                  <p className="join-upi-unavailable" role="status">
                    {upiSettingsState === 'loading'
                      ? 'Loading UPI payment settings…'
                      : upiSettingsState === 'unavailable'
                        ? `UPI settings could not be loaded. ${upiSettingsError} Choose Cash at Gym or contact the team.`
                        : 'GPay / UPI is not configured yet. Choose Cash at Gym or contact the team.'}
                  </p>
                )}
                {hasUpiSettings && !preferredPlan && (
                  <p className="join-upi-unavailable" role="status">
                    Choose a membership plan above to unlock GPay / UPI payment and QR.
                  </p>
                )}
                {hasUpiSettings && preferredPlan && !canUseUpi && (
                  <p className="join-upi-unavailable" role="status">
                    This plan does not have a price set for online payment. Choose Cash at Gym or contact the team.
                  </p>
                )}
              </fieldset>
              {paymentMethod === 'upi' && hasRazorpay && (
                <section className="join-upi-panel join-field-wide" aria-label="Automatic GPay and UPI payment">
                  <div className="join-upi-heading">
                    <QrCode size={18} aria-hidden="true" />
                    <div>
                      <strong>Pay {selectedPlan ? formatCurrency(selectedPlan.price) : 'your plan amount'} via GPay / UPI</strong>
                      <small>Opens Razorpay checkout (GPay, PhonePe, Paytm & UPI QR). Your membership activates and records automatically.</small>
                    </div>
                  </div>
                </section>
              )}
              {paymentMethod === 'upi' && !hasRazorpay && (
                <section className="join-upi-panel join-field-wide" aria-label="GPay and UPI payment details">
                  <div className="join-upi-heading">
                    <QrCode size={18} aria-hidden="true" />
                    <div>
                      <strong>Pay {selectedPlan ? formatCurrency(selectedPlan.price) : 'your plan amount'}</strong>
                      <small>Scan with any UPI app. Your payment will be verified by the gym team.</small>
                    </div>
                  </div>
                  {upiLinkError && <p className="join-form-message join-form-error">{upiLinkError}</p>}
                  {upiPaymentUri && upiQrError.uri === upiPaymentUri && upiQrError.message && (
                    <p className="join-form-message join-form-error">{upiQrError.message}</p>
                  )}
                  {upiPaymentUri && (
                    <div className="join-upi-payment-details">
                      {upiQrCode.uri === upiPaymentUri && upiQrCode.dataUrl ? (
                        <img className="join-upi-qr" src={upiQrCode.dataUrl} alt="QR code for this membership payment" />
                      ) : (
                        <div className="join-upi-qr join-upi-qr-loading" role="status">
                          {upiQrError.uri === upiPaymentUri && upiQrError.message
                            ? 'UPI QR unavailable'
                            : 'Generating UPI QR…'}
                        </div>
                      )}
                      <div className="join-upi-payment-info">
                        <span className="join-upi-payee">{upiSettings.upi_payee_name}</span>
                        <button
                          aria-label={`Copy UPI ID ${upiSettings.upi_id}`}
                          className="join-upi-copy"
                          onClick={copyUpiId}
                          type="button"
                        >
                          <span>{upiSettings.upi_id}</span>
                          <Copy size={14} aria-hidden="true" />
                        </button>
                        {upiCopyMessage && <small role="status">{upiCopyMessage}</small>}
                        <strong className="join-upi-amount">
                          {selectedPlan ? formatCurrency(selectedPlan.price) : ''}
                        </strong>
                        <a
                          className="join-upi-open-app"
                          href={upiPaymentUri}
                        >
                          <ExternalLink size={14} aria-hidden="true" />
                          Open GPay / UPI App
                        </a>
                      </div>
                    </div>
                  )}
                  <label className="join-field join-upi-utr-field">
                    <span>UPI transaction ID / UTR</span>
                    <input
                      autoComplete="off"
                      inputMode="numeric"
                      maxLength={12}
                      name="transaction_id"
                      onChange={(event) => setTransactionId(event.target.value)}
                      pattern="[0-9]{12}"
                      placeholder="12-digit reference number"
                      required
                      value={transactionId}
                    />
                    <small>Enter the UTR shown in your UPI app after paying.</small>
                  </label>
                </section>
              )}
              <label className="join-honeypot" aria-hidden="true">
                Leave this field empty
                <input autoComplete="off" name="website_url" tabIndex={-1} />
              </label>
              <label className="join-consent join-field-wide">
                <input name="whatsapp_consent" required type="checkbox" />
                <span>I agree to receive a WhatsApp update about this registration and payment.</span>
              </label>
              {formError && (
                <p className="join-form-message join-form-error join-field-wide" role="alert">
                  {formError}
                </p>
              )}
              <button
                className="join-submit join-field-wide"
                disabled={
                  !supabase ||
                  submitting ||
                  plansState !== 'ready' ||
                  plans.length === 0 ||
                  (paymentMethod === 'upi' && !canUseUpi)
                }
                type="submit"
              >
                {submitting
                  ? paymentMethod === 'upi'
                    ? hasRazorpay ? 'Opening GPay / UPI…' : 'Submitting UTR…'
                    : 'Sending request…'
                  : paymentMethod === 'upi'
                    ? hasRazorpay
                      ? `Pay ${selectedPlan ? formatCurrency(selectedPlan.price) : ''} & Join`
                      : 'Submit UTR for verification'
                    : 'Send cash request'}
              </button>
              <p className="join-privacy join-field-wide">
                {paymentMethod === 'upi'
                  ? hasRazorpay
                    ? 'Payment is verified automatically via Razorpay webhook and added to the gym ledger immediately.'
                    : 'A submitted UTR is not verified automatically. Membership activates only after the gym confirms payment.'
                  : 'Your request is saved for staff review, not added directly to member records.'}
              </p>
            </form>
          </section>
        )}
      </div>
      <footer className="join-footer">
        <span>{brand.name.toUpperCase()}</span>
        <span>{brand.tagline}</span>
      </footer>
    </main>
  )
}
