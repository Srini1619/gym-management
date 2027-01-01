import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Dumbbell, Zap } from 'lucide-react'
import UpiQrCard from '../components/UpiQrCard'
import { formatCurrency, formatDate } from '../lib/membership'
import { loadRazorpayCheckoutScript } from '../lib/upi'
import '../components/SmartGymSuite.css'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export default function PublicRenewalPage({ memberId, supabase }) {
  const [info, setInfo] = useState(null)
  const [upiSettings, setUpiSettings] = useState(null)
  const [selectedPlanName, setSelectedPlanName] = useState('')
  const [state, setState] = useState(supabase && UUID_PATTERN.test(memberId) ? 'loading' : 'invalid')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState(null)

  useEffect(() => {
    if (!supabase || !UUID_PATTERN.test(memberId)) return undefined
    let cancelled = false

    Promise.all([
      supabase.rpc('get_public_renewal_info', { p_member_id: memberId }),
      supabase
        .from('gym_public_settings')
        .select('upi_id,upi_payee_name,razorpay_enabled,razorpay_key_id')
        .eq('id', true)
        .maybeSingle(),
    ])
      .then(([renewRes, settingsRes]) => {
        if (cancelled) return
        if (renewRes.error || !renewRes.data?.member) {
          setError(renewRes.error?.message || 'Renewal link is invalid or member was not found.')
          setState('error')
          return
        }
        setInfo(renewRes.data)
        const plans = renewRes.data.plans ?? []
        const currentMatch = plans.find((p) => p.name === renewRes.data.member.membership_plan) ?? plans[0]
        setSelectedPlanName(currentMatch?.name ?? '')
        if (!settingsRes.error && settingsRes.data) {
          setUpiSettings(settingsRes.data)
        }
        setState('ready')
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load renewal page.')
          setState('error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase, memberId])

  const plans = info?.plans ?? []
  const selectedPlan = plans.find((p) => p.name === selectedPlanName)
  const hasRazorpay = Boolean(upiSettings?.razorpay_enabled && upiSettings?.razorpay_key_id)

  async function renewWithRazorpay() {
    if (!supabase || !info?.member || !selectedPlan) return
    setBusy(true)
    setError('')
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('create-razorpay-order', {
        body: {
          orderType: 'renewal',
          memberId: info.member.id,
          planName: selectedPlan.name,
        },
      })
      if (invokeError) throw new Error(invokeError.message || 'Could not start Razorpay renewal.')
      if (!data?.orderId || !data?.keyId) {
        throw new Error(data?.error || 'Payment order details were incomplete.')
      }
      const Razorpay = await loadRazorpayCheckoutScript()
      const checkout = new Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || 'INR',
        name: upiSettings?.upi_payee_name || 'The Royal Fitness Manager',
        description: `Renew #${info.member.roll_number} — ${selectedPlan.name}`,
        order_id: data.orderId,
        theme: { color: '#0d9488' },
        handler(response) {
          setSuccess({
            plan: selectedPlan.name,
            amount: selectedPlan.price,
            paymentId: response.razorpay_payment_id || data.orderId,
          })
        },
      })
      checkout.open()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not launch GPay / UPI renewal.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="renew-page">
      <header className="join-header">
        <a className="join-brand" href="/">
          <span className="join-brand-mark"><Dumbbell size={20} aria-hidden="true" /></span>
          <span>GYM<span> MANAGER</span></span>
        </a>
        <a className="join-back-link" href="/"><ArrowLeft size={15} aria-hidden="true" /> Gym home</a>
      </header>

      <div className="renew-shell">
        {state === 'loading' && <p className="table-message">Loading your renewal details…</p>}
        {(state === 'invalid' || state === 'error') && (
          <div className="data-notice data-notice-error" role="alert">
            <strong>Renewal link unavailable.</strong>
            <span>{error || 'Check the link sent on WhatsApp or ask reception.'}</span>
          </div>
        )}

        {state === 'ready' && success && (
          <section className="panel" style={{ padding: 24, display: 'grid', gap: 12 }}>
            <span className="smart-live-pill tone-quiet" style={{ justifySelf: 'start' }}>
              <Check size={13} /> Renewal Payment Received
            </span>
            <h1 style={{ margin: 0, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 38 }}>
              Welcome back, {info.member.full_name.split(' ')[0]}!
            </h1>
            <p className="welcome-subtitle">
              {success.plan} renewal ({formatCurrency(success.amount)}) received · Ref: <strong>{success.paymentId}</strong>.
              Your membership extends automatically once the webhook confirms.
            </p>
            <a className="secondary-button" href="/" style={{ justifySelf: 'start' }}>Return to gym website</a>
          </section>
        )}

        {state === 'ready' && !success && (
          <>
            <section className="panel" style={{ padding: 22, display: 'grid', gap: 12 }}>
              <p className="panel-kicker" style={{ margin: 0 }}>One-tap membership renewal</p>
              <h1 style={{ margin: 0, fontFamily: 'Barlow Condensed, sans-serif', fontSize: 40, lineHeight: 0.96 }}>
                Renew {info.member.full_name}
              </h1>
              <p className="welcome-subtitle" style={{ margin: 0 }}>
                Roll #{info.member.roll_number} · Current plan: <strong>{info.member.membership_plan}</strong> · Ends{' '}
                <strong>{formatDate(info.member.membership_end_date)}</strong>
              </p>
            </section>

            <section className="panel" style={{ padding: 22, display: 'grid', gap: 14 }}>
              <h2 style={{ margin: 0, fontSize: 15 }}>Choose renewal plan</h2>
              <div className="renew-plan-grid">
                {plans.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    className={`renew-plan-card${selectedPlanName === plan.name ? ' is-selected' : ''}`}
                    onClick={() => setSelectedPlanName(plan.name)}
                  >
                    <strong>{plan.name}</strong>
                    <span>{Number(plan.price) > 0 ? formatCurrency(plan.price) : 'Ask at desk'}</span>
                    <small style={{ color: 'var(--color-secondary)', fontSize: 10 }}>
                      {plan.duration_months} month{plan.duration_months === 1 ? '' : 's'}
                    </small>
                  </button>
                ))}
              </div>

              {selectedPlan && Number(selectedPlan.price) > 0 && (
                <>
                  {hasRazorpay && (
                    <button
                      className="primary-button"
                      disabled={busy}
                      onClick={renewWithRazorpay}
                      type="button"
                      style={{ minHeight: 46, justifyContent: 'center' }}
                    >
                      <Zap size={15} aria-hidden="true" />
                      {busy ? 'Opening GPay / UPI…' : `Renew instantly — ${formatCurrency(selectedPlan.price)}`}
                    </button>
                  )}

                  {error && <div className="data-notice data-notice-error" role="alert"><strong>{error}</strong></div>}

                  <UpiQrCard
                    amount={selectedPlan.price}
                    heading={`Scan to renew — ${formatCurrency(selectedPlan.price)}`}
                    note={`Renew Roll ${info.member.roll_number} ${selectedPlan.name}`}
                    payeeName={upiSettings?.upi_payee_name}
                    subtitle="Direct GPay / PhonePe / Paytm scanner with your gym's custom name."
                    upiId={upiSettings?.upi_id}
                  />
                </>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}
