import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Dumbbell, ShieldCheck } from 'lucide-react'
import { formatCurrency } from '../lib/membership'
import {
  normalizeWhatsAppPhone,
  validateSelfRegistration,
} from '../lib/selfRegistration'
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

function whatsappResult(data, error) {
  if (error) {
    if (error.context?.status === 429) {
      return {
        status: 'unavailable',
        message: 'Your request is saved, but no WhatsApp was queued because this number reached the limit of three registration messages per hour. The gym can follow up using your reference.',
      }
    }
    return {
      status: 'unavailable',
      message: `Your request is saved, but WhatsApp could not be queued${error.message ? `: ${error.message}` : ''}. The gym can follow up using your reference.`,
    }
  }
  if (data?.status === 'sent') {
    return { status: 'sent', message: 'WhatsApp accepted your confirmation message.' }
  }
  if (data?.status === 'pending') {
    return {
      status: 'pending',
      message: data.message || 'No WhatsApp message was sent. The request is recorded as pending.',
    }
  }
  if (data?.status === 'failed') {
    return {
      status: 'failed',
      message: data.message || 'The request is saved, but WhatsApp did not accept the message.',
    }
  }
  return {
    status: 'unavailable',
    message: 'Your request is saved, but WhatsApp delivery could not be confirmed.',
  }
}

export default function SelfRegistrationPage({ supabase }) {
  const [plans, setPlans] = useState([])
  const [plansState, setPlansState] = useState(supabase ? 'loading' : 'unconfigured')
  const [plansError, setPlansError] = useState('')
  const [preferredPlan, setPreferredPlan] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [submission, setSubmission] = useState(null)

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

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')

    const form = event.currentTarget
    const values = new FormData(form)
    if (String(values.get('website_url') ?? '').trim()) {
      setFormError('The request could not be submitted. Please try again.')
      return
    }

    const fields = {
      full_name: String(values.get('full_name') ?? '').trim(),
      phone_number: String(values.get('phone_number') ?? '').trim(),
      email: String(values.get('email') ?? '').trim(),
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

    setSubmitting(true)
    try {
      const referenceId = crypto.randomUUID()
      const phoneNumber = normalizeWhatsAppPhone(fields.phone_number)
      const emergencyContact = fields.emergency_contact
        ? normalizeWhatsAppPhone(fields.emergency_contact)
        : null
      const { error } = await supabase.from('member_inquiries').insert({
        id: referenceId,
        lead_type: 'registration',
        full_name: fields.full_name,
        phone_number: phoneNumber,
        email: fields.email || null,
        preferred_plan: fields.preferred_plan,
        preferred_start_date: fields.preferred_start_date,
        emergency_contact: emergencyContact,
        message: fields.message || null,
        whatsapp_consent: true,
      })
      if (error) {
        throw new Error(error.message)
      }

      let messageResult
      try {
        const response = await supabase.functions.invoke('send-registration-confirmation', {
          body: { inquiryId: referenceId },
        })
        messageResult = whatsappResult(response.data, response.error)
      } catch (error) {
        messageResult = whatsappResult(null, error)
      }

      setSubmission({
        ...fields,
        phone_number: phoneNumber,
        emergency_contact: emergencyContact,
        referenceId,
        whatsapp: messageResult,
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

  const chosenPlan = plans.find((plan) => plan.name === submission?.preferred_plan)

  return (
    <main className="self-registration">
      <header className="join-header">
        <a className="join-brand" href="/" aria-label="GYM Management home">
          <span className="join-brand-mark"><Dumbbell size={20} aria-hidden="true" /></span>
          <span>GYM<span> MANAGEMENT</span></span>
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
          <h1>{submission ? 'We’ve got your request.' : <>Your next chapter<br />starts on the floor.</>}</h1>
          <p>
            {submission
              ? 'Your details are with our team. Keep this reference handy while we review your preferred plan.'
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
            <div
              className={`join-whatsapp-result join-whatsapp-${submission.whatsapp.status}`}
              role="status"
            >
              <ShieldCheck size={17} aria-hidden="true" />
              <span>{submission.whatsapp.message}</span>
            </div>
            <p className="join-review-note">
              This is a request only. Your membership begins after the gym team reviews and enrolls you.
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
                <span>Preferred plan</span>
                <select
                  disabled={plansState !== 'ready' || plans.length === 0}
                  onChange={(event) => setPreferredPlan(event.target.value)}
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
              <label className="join-honeypot" aria-hidden="true">
                Leave this field empty
                <input autoComplete="off" name="website_url" tabIndex={-1} />
              </label>
              <label className="join-consent join-field-wide">
                <input name="whatsapp_consent" required type="checkbox" />
                <span>I agree to receive one WhatsApp message confirming this registration request.</span>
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
                  plans.length === 0
                }
                type="submit"
              >
                {submitting ? 'Sending request…' : 'Send registration request'}
              </button>
              <p className="join-privacy join-field-wide">
                Your request is saved for staff review, not added directly to member records.
              </p>
            </form>
          </section>
        )}
      </div>
      <footer className="join-footer">
        <span>GYM MANAGEMENT</span>
        <span>Train with intent.</span>
      </footer>
    </main>
  )
}
