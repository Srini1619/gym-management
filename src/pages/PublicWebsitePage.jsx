import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock3,
  Dumbbell,
  HeartPulse,
  LockKeyhole,
  Menu,
  PersonStanding,
  ShowerHead,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react'
import LiveCrowdMeter from '../components/LiveCrowdMeter'
import PlanRecommender from '../components/PlanRecommender'
import { formatCurrency } from '../lib/membership'
import { validateInquiry } from '../lib/inquiries'
import { useGymBrand } from '../components/useGymBrand'
import GymLogo from '../components/GymLogo'
import { splitBrandName } from '../lib/brand'
import './PublicWebsite.css'

const FACILITIES = [
  {
    icon: Dumbbell,
    name: 'Strength training',
    description: 'A considered range of free weights, racks, and resistance equipment.',
    number: '01',
  },
  {
    icon: HeartPulse,
    name: 'Cardio zone',
    description: 'Space and equipment for steady-state work, intervals, and warm-ups.',
    number: '02',
  },
  {
    icon: PersonStanding,
    name: 'Personal coaching',
    description: 'One-to-one guidance shaped around your experience and goals.',
    number: '03',
  },
  {
    icon: Activity,
    name: 'Functional area',
    description: 'Open floor space for mobility, conditioning, and movement practice.',
    number: '04',
  },
  {
    icon: ShowerHead,
    name: 'Lockers and showers',
    description: 'Practical changing facilities for before and after your session.',
    number: '05',
  },
  {
    icon: UsersRound,
    name: 'A training community',
    description: 'A welcoming floor where consistency matters more than comparison.',
    number: '06',
  },
]

function InquiryForm({
  leadType,
  onPlanChange,
  preferredPlan,
  plans,
  plansState,
  supabase,
}) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const registration = leadType === 'registration'

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')
    const form = event.currentTarget
    const values = new FormData(form)
    const fullName = String(values.get('full_name') ?? '').trim()
    const phoneNumber = String(values.get('phone_number') ?? '').trim()
    const email = String(values.get('email') ?? '').trim()
    const message = String(values.get('message') ?? '').trim()
    const validationError = validateInquiry({
      full_name: fullName,
      phone_number: phoneNumber,
      email,
      message,
      preferred_plan: preferredPlan,
    }, leadType, plans)
    if (validationError) {
      setError(validationError)
      return
    }
    if (!supabase) {
      setError('The inquiry could not be saved because the Supabase connection is not configured.')
      return
    }
    if (registration && plansState !== 'ready') {
      setError('Membership plans are unavailable. Please try again later.')
      return
    }

    setSubmitting(true)
    try {
      const { error: saveError } = await supabase.from('member_inquiries').insert({
        lead_type: leadType,
        full_name: fullName,
        phone_number: phoneNumber,
        email,
        preferred_plan: registration ? preferredPlan : null,
        message: registration ? null : message,
      })
      if (saveError) {
        throw new Error(saveError.message)
      }

      setSuccess(
        registration
          ? 'Your registration request has been recorded for gym staff to review.'
          : 'Your message has been recorded. Gym staff can now follow up with you.',
      )
      form.reset()
      onPlanChange?.('')
    } catch (saveError) {
      setError(saveError instanceof Error
        ? saveError.message
        : 'The inquiry could not be saved. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      className={`public-form${registration ? ' public-registration-form' : ' public-contact-form'}`}
      onSubmit={handleSubmit}
    >
      <label className="public-field">
        <span>Your name</span>
        <input
          autoComplete="name"
          maxLength={120}
          minLength={2}
          name="full_name"
          placeholder="Full name"
          required
        />
      </label>
      <label className="public-field">
        <span>Phone number</span>
        <input
          autoComplete="tel"
          maxLength={30}
          minLength={7}
          name="phone_number"
          pattern="[+0-9(). -]{7,30}"
          placeholder="+91 00000 00000"
          required
          type="tel"
        />
      </label>
      <label className="public-field">
        <span>Email address</span>
        <input
          autoComplete="email"
          maxLength={254}
          name="email"
          placeholder="you@example.com"
          required
          type="email"
        />
      </label>
      {registration ? (
        <label className="public-field">
          <span>Preferred plan</span>
          <select
            disabled={plansState !== 'ready' || plans.length === 0}
            onChange={(event) => onPlanChange(event.target.value)}
            required
            value={preferredPlan}
          >
            <option value="">
              {plansState === 'ready'
                ? 'Choose a plan'
                : plansState === 'unconfigured'
                  ? 'Plans unavailable'
                  : 'Plans are loading'}
            </option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.name}>{plan.name}</option>
            ))}
          </select>
        </label>
      ) : (
        <label className="public-field public-field-wide">
          <span>Your message</span>
          <textarea
            maxLength={2000}
            name="message"
            placeholder="Tell us how we can help."
            required
            rows={4}
          />
        </label>
      )}
      {registration && plansState === 'error' && (
        <p className="public-form-error public-field-wide" role="alert">
          Membership plans could not be loaded. Please contact the gym another way.
        </p>
      )}
      {registration && plansState === 'ready' && plans.length === 0 && (
        <p className="public-form-error public-field-wide" role="alert">
          No membership plans are visible yet. The gym must publish a plan before registration requests can be sent.
        </p>
      )}
      {!supabase && (
        <p className="public-form-error public-field-wide" role="alert">
          Online inquiries are unavailable until the gym database is connected.
        </p>
      )}
      {error && <p className="public-form-error public-field-wide" role="alert">{error}</p>}
      {success && <p className="public-form-success public-field-wide" role="status">{success}</p>}
      <button
        className="public-button public-button-gold public-form-submit"
        disabled={!supabase || submitting || (registration && (plansState !== 'ready' || plans.length === 0))}
        type="submit"
      >
        {submitting
          ? 'Sending…'
          : registration
            ? 'Send registration request'
            : 'Send inquiry'}
        <ArrowUpRight size={16} aria-hidden="true" />
      </button>
      <p className="public-form-privacy public-field-wide">
        Your details are sent to gym staff for follow-up. This form does not create a member account or membership.
      </p>
    </form>
  )
}

export default function PublicWebsitePage({ supabase }) {
  const { brand } = useGymBrand()
  const wordmark = splitBrandName(brand.name)
  const [plans, setPlans] = useState([])
  const [plansState, setPlansState] = useState(supabase ? 'loading' : 'unconfigured')
  const [plansError, setPlansError] = useState('')
  const [preferredPlan, setPreferredPlan] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)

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
    const sections = [...document.querySelectorAll('.public-site .public-reveal')]
    if (sections.length === 0) {
      return undefined
    }

    const showAll = () => sections.forEach((section) => section.classList.add('is-visible'))
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !('IntersectionObserver' in window)
    ) {
      showAll()
      return undefined
    }

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        }
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' })

    for (const section of sections) {
      section.classList.add('reveal-ready')
      observer.observe(section)
    }

    return () => observer.disconnect()
  }, [])

  function closeMenu() {
    setMenuOpen(false)
  }

  return (
    <div className="public-site">
      <header className="public-header">
        <a className="public-brand" href="#home" onClick={closeMenu}>
          <GymLogo size={34} />
          <span>{wordmark.primary}<span>{wordmark.accent}</span><small>{brand.tagline.toUpperCase()}</small></span>
        </a>
        <button
          className="public-menu-toggle"
          type="button"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
        <nav className={`public-nav${menuOpen ? ' is-open' : ''}`} aria-label="Public website">
          <a href="#about" onClick={closeMenu}>About</a>
          <a href="#plans" onClick={closeMenu}>Plans</a>
          <a href="#facilities" onClick={closeMenu}>Facilities</a>
          <a href="#contact" onClick={closeMenu}>Contact</a>
          <span className="public-nav-divider" />
          <a className="public-login-link" href="/member-login" onClick={closeMenu}>Member login</a>
          <a className="public-login-link" href="/login" onClick={closeMenu}>Admin login</a>
          <a className="public-button public-button-gold" href="/join" onClick={closeMenu}>Join now</a>
        </nav>
      </header>

      <main>
        <section className="public-hero" id="home">
          <div className="public-hero-content">
            <p className="public-eyebrow"><span />Built for the work that moves you</p>
            <h1 className="public-hero-title">
              <span className="public-hero-line">Make strength</span>
              <span className="public-hero-line">part of your <em>story.</em></span>
            </h1>
            <p className="public-hero-copy">
              A focused training floor, thoughtful coaching, and a community that keeps showing up.
              Start where you are. Build from there.
            </p>
            <div className="public-hero-actions">
              <a className="public-button public-button-gold" href="/join">
                Join now <ArrowUpRight size={16} aria-hidden="true" />
              </a>
              <a className="public-button public-button-outline" href="#plans">
                View plans <ArrowDownRight size={15} aria-hidden="true" />
              </a>
            </div>
            <p className="public-hero-note">
              <LockKeyhole size={13} aria-hidden="true" />
              New memberships are reviewed by our team before activation.
            </p>
          </div>
          <div className="public-hero-art" aria-hidden="true">
            <div className="public-art-index">GYM / 01</div>
            <div className="public-art-ring public-art-ring-outer" />
            <div className="public-art-ring public-art-ring-inner" />
            <div className="public-art-cross public-art-cross-horizontal" />
            <div className="public-art-cross public-art-cross-vertical" />
            <div className="public-art-emblem"><Dumbbell size={57} strokeWidth={1.15} /></div>
            <div className="public-art-badge public-art-badge-power">
              <span>POWER</span><strong>BUILT DAILY</strong>
            </div>
            <div className="public-art-badge public-art-badge-focus">
              <span>FOCUS</span><strong>YOUR OWN PACE</strong>
            </div>
            <span className="public-art-word">FORM<br />FOLLOWS<br />EFFORT</span>
            <span className="public-art-side">STRENGTH / CONDITIONING / COMMUNITY</span>
            <span className="public-art-caption">A PLACE TO PUT IN THE WORK</span>
          </div>
          <div className="public-hero-ticker" aria-label="Live motion, train with intent">
            <span className="public-live-dot" aria-hidden="true" />
            <span className="public-ticker-copy"><strong>LIVE MOTION</strong><small>Train with intent</small></span>
            <svg viewBox="0 0 140 24" aria-hidden="true">
              <path d="M1 12h30l7-7 9 14 11-18 11 23 10-13h20l6-6 8 12 8-5h18" />
            </svg>
          </div>
          <a className="public-scroll-cue" href="#highlights" aria-label="Scroll to gym highlights">
            <span>Scroll</span><ArrowDownRight size={14} aria-hidden="true" />
          </a>
        </section>

        <section className="public-highlights public-reveal" id="highlights" aria-label="Gym highlights">
          <div className="public-highlight">
            <Dumbbell size={18} aria-hidden="true" />
            <div><strong>Equipment that works</strong><span>Tools for strength at every level.</span></div>
          </div>
          <div className="public-highlight">
            <PersonStanding size={18} aria-hidden="true" />
            <div><strong>Coaching with purpose</strong><span>Clear guidance, built around you.</span></div>
          </div>
          <div className="public-highlight">
            <Clock3 size={18} aria-hidden="true" />
            <div><strong>Room for your routine</strong><span>Timings designed for real schedules.</span></div>
          </div>
          <div className="public-highlight">
            <UsersRound size={18} aria-hidden="true" />
            <div><strong>Better, together</strong><span>Good energy. No comparison.</span></div>
          </div>
        </section>

        <section className="public-section public-reveal" style={{ paddingTop: 28, paddingBottom: 12 }}>
          <LiveCrowdMeter supabase={supabase} />
        </section>

        <section className="public-about public-section public-reveal" id="about">
          <div className="public-section-label">
            <span>01</span>
            <span>About the gym</span>
          </div>
          <div className="public-about-grid">
            <h2>Consistency is a<br />strength of its own.</h2>
            <div className="public-about-copy">
              <p className="public-about-lede">
                We believe a good gym makes it easier to come back tomorrow.
              </p>
              <p>
                {brand.name} brings purposeful equipment, practical coaching, and a welcoming
                training floor together in one place. Our mission is simple: help every member
                build confidence through steady, sustainable work.
              </p>
              <a className="public-text-link" href="#facilities">
                Find your training space <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
          <div className="public-stat-row">
            <div><strong>06</strong><span>dedicated training spaces</span></div>
            <div>
              <strong>{plansState === 'ready' && plans.length > 0 ? String(plans.length).padStart(2, '0') : '—'}</strong>
              <span>membership options published online</span>
            </div>
            <p><Sparkles size={16} aria-hidden="true" />Progress looks different on everyone. Your training should too.</p>
          </div>
        </section>

        <PlanRecommender plans={plans} />

        <section className="public-plans public-section public-reveal" id="plans">
          <div className="public-section-label">
            <span>02</span>
            <span>Membership</span>
          </div>
          <div className="public-section-heading">
            <div>
              <p className="public-eyebrow"><span />Choose your commitment</p>
              <h2>Plans that fit<br />your pace.</h2>
            </div>
            <p>Current durations and prices are pulled directly from the gym’s membership plan list.</p>
          </div>

          {plansState === 'loading' && <p className="public-inline-state">Loading membership plans…</p>}
          {plansState === 'unconfigured' && (
            <p className="public-inline-state">Online plans will appear when the gym database is connected.</p>
          )}
          {plansState === 'error' && (
            <div className="public-inline-state public-inline-error" role="alert">
              Membership plans could not be loaded: {plansError}
            </div>
          )}
          {plansState === 'ready' && plans.length === 0 && (
            <p className="public-inline-state">
              No plans are visible yet. Confirm the public website migration is applied and a plan is configured, or contact the gym.
            </p>
          )}
          {plansState === 'ready' && plans.length > 0 && (
            <div className="public-plan-grid">
              {plans.map((plan, index) => (
                <article className={`public-plan-card${index === 0 ? ' public-plan-featured' : ''}`} key={plan.id}>
                  <div className="public-plan-topline">
                    <span>{plan.name}</span>
                    {index === 0 && <small>SHORTEST TERM</small>}
                  </div>
                  <p className="public-plan-duration">
                    {plan.duration_months} {Number(plan.duration_months) === 1 ? 'month' : 'months'}
                  </p>
                  <p className="public-plan-price">
                    {Number(plan.price) > 0 ? formatCurrency(plan.price) : 'Ask at the gym'}
                    {Number(plan.price) > 0 && <small> / term</small>}
                  </p>
                  {Number(plan.price) <= 0 && <small className="public-plan-price-note">Price not set online</small>}
                  <a
                    className="public-plan-link"
                    href="#registration"
                    onClick={() => setPreferredPlan(plan.name)}
                  >
                    Ask about this plan <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                </article>
              ))}
            </div>
          )}
          <p className="public-plans-footnote">
            Sending a request does not activate a membership or create an account. Our team will confirm availability and next steps.
          </p>
        </section>

        <section className="public-facilities public-section public-reveal" id="facilities">
          <div className="public-section-label">
            <span>03</span>
            <span>On the floor</span>
          </div>
          <div className="public-section-heading public-facilities-heading">
            <div>
              <p className="public-eyebrow"><span />Space for every kind of progress</p>
              <h2>Built to keep<br />you moving.</h2>
            </div>
            <p>From your first warm-up to the last set, find the space and support you need.</p>
          </div>
          <div className="public-facility-grid">
            {FACILITIES.map(({ icon: Icon, name, description, number }) => (
              <article className="public-facility-card" key={number}>
                <span className="public-facility-number">{number}</span>
                <Icon size={21} strokeWidth={1.5} aria-hidden="true" />
                <h3>{name}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="public-registration public-section public-reveal" id="registration">
          <div className="public-section-label">
            <span>04</span>
            <span>Start here</span>
          </div>
          <div className="public-registration-grid">
            <div className="public-registration-copy">
              <p className="public-eyebrow"><span />Your next session starts with a conversation</p>
              <h2>Ready to<br />get moving?</h2>
              <p>
                Tell us a little about yourself and the plan you’re considering. A gym administrator
                will review your request and follow up.
              </p>
              <div className="public-registration-note">
                <LockKeyhole size={15} aria-hidden="true" />
                <span>Your request goes to staff review. It never writes directly to member records.</span>
              </div>
            </div>
            <div className="public-form-card">
              <div className="public-form-card-heading">
                <span>New member request</span>
                <span>Registration</span>
              </div>
              <InquiryForm
                leadType="registration"
                onPlanChange={setPreferredPlan}
                preferredPlan={preferredPlan}
                plans={plans}
                plansState={plansState}
                supabase={supabase}
              />
            </div>
          </div>
        </section>

        <section className="public-contact public-section public-reveal" id="contact">
          <div className="public-section-label">
            <span>05</span>
            <span>Find us</span>
          </div>
          <div className="public-contact-grid">
            <div>
              <p className="public-eyebrow"><span />Come through. Say hello.</p>
              <h2>Good work<br />starts here.</h2>
              <p className="public-contact-intro">
                Our contact details are being updated. Send a note and the team will get back to you.
              </p>
              <div className="public-contact-details">
                <div><span>Address</span><strong>{brand.address || 'Gym address to be added'}</strong></div>
                <div><span>Phone</span><strong>{brand.phone || 'Phone number to be added'}</strong></div>
                <div><span>Email</span><strong>{brand.email || 'Email address to be added'}</strong></div>
                <div><span>Opening hours</span><strong>{brand.hours || 'Hours to be confirmed'}</strong></div>
              </div>
            </div>
            <div className="public-form-card public-contact-card">
              <div className="public-form-card-heading">
                <span>Contact the team</span>
                <span>Inquiry</span>
              </div>
              <InquiryForm
                leadType="contact"
                plans={plans}
                plansState={plansState}
                supabase={supabase}
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="public-footer">
        <a className="public-brand" href="#home">
          <GymLogo size={30} />
          <span>{wordmark.primary}<span>{wordmark.accent}</span><small>{brand.tagline.toUpperCase()}</small></span>
        </a>
        <span>Strength is built, one session at a time.</span>
        <div>
          <a href="/login">Admin login</a>
          <a href="/member-login">Member login</a>
        </div>
      </footer>
    </div>
  )
}
