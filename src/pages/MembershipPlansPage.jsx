import { useEffect, useState } from 'react'
import { formatCurrency } from '../lib/membership'

const PLAN_COLUMNS = 'id,name,duration_months,price'

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

export default function MembershipPlansPage({ supabase }) {
  const [plans, setPlans] = useState([])
  const [drafts, setDrafts] = useState({})
  const [loadState, setLoadState] = useState(supabase ? 'loading' : 'unconfigured')
  const [loadError, setLoadError] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [rowErrors, setRowErrors] = useState({})
  const [savedId, setSavedId] = useState(null)

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadPlans() {
      setLoadState('loading')
      setLoadError('')

      try {
        const { data, error } = await supabase
          .from('membership_plans')
          .select(PLAN_COLUMNS)
          .order('duration_months', { ascending: true })

        if (error) {
          throw new Error(error.message)
        }

        if (!cancelled) {
          const loadedPlans = data ?? []
          setPlans(loadedPlans)
          setDrafts(Object.fromEntries(
            loadedPlans.map((plan) => [
              plan.id,
              {
                duration_months: String(plan.duration_months),
                price: String(plan.price),
              },
            ]),
          ))
          setLoadState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorText(error, 'Membership plans could not be loaded.'))
          setLoadState('error')
        }
      }
    }

    loadPlans()
    return () => {
      cancelled = true
    }
  }, [supabase])

  function updateDraft(planId, field, value) {
    setDrafts((current) => ({
      ...current,
      [planId]: { ...current[planId], [field]: value },
    }))
    setRowErrors((current) => ({ ...current, [planId]: '' }))
    setSavedId(null)
  }

  async function savePlan(plan) {
    const draft = drafts[plan.id]
    const duration = Number(draft?.duration_months)
    const price = Number(draft?.price)

    if (!Number.isInteger(duration) || duration < 1 || duration > 120) {
      setRowErrors((current) => ({
        ...current,
        [plan.id]: 'Duration must be between 1 and 120 whole months.',
      }))
      return
    }

    if (!draft?.price?.trim() || !Number.isFinite(price) || price <= 0) {
      setRowErrors((current) => ({
        ...current,
        [plan.id]: 'Enter a price greater than zero.',
      }))
      return
    }

    setSavingId(plan.id)
    setRowErrors((current) => ({ ...current, [plan.id]: '' }))
    setSavedId(null)

    try {
      const { data, error } = await supabase
        .from('membership_plans')
        .update({ duration_months: duration, price })
        .eq('id', plan.id)
        .select(PLAN_COLUMNS)
        .single()

      if (error) {
        throw new Error(error.message)
      }
      if (!data) {
        throw new Error('The updated plan was not returned by the database.')
      }

      setPlans((current) => current.map((item) => (item.id === data.id ? data : item)))
      setDrafts((current) => ({
        ...current,
        [data.id]: {
          duration_months: String(data.duration_months),
          price: String(data.price),
        },
      }))
      setSavedId(data.id)
    } catch (error) {
      setRowErrors((current) => ({
        ...current,
        [plan.id]: errorText(error, 'The membership plan could not be saved.'),
      }))
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="dashboard-content plans-page">
      <section className="welcome-row plans-welcome" aria-labelledby="plans-heading">
        <div>
          <p className="panel-kicker">Membership setup</p>
          <h1 id="plans-heading">Membership plans</h1>
          <p className="welcome-subtitle">
            Set the duration and price used for new member memberships.
          </p>
        </div>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>Membership plans need a Supabase connection.</strong>
          <span>Connect the project and apply the plans and payments migration.</span>
        </div>
      )}
      {loadState === 'error' && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Membership plans could not be loaded.</strong>
          <span>{loadError}</span>
        </div>
      )}

      <section className="panel plans-panel" aria-label="Editable membership plans">
        <div className="panel-heading plans-panel-heading">
          <div>
            <p className="panel-kicker">Available plans</p>
            <h2>Prices and durations</h2>
          </div>
          <span className="sample-tag live-tag">{loadState === 'ready' ? 'Live' : 'Database'}</span>
        </div>
        <p className="plans-note">
          Plan prices start at ₹0 because no prices were supplied. Set each price here;
          existing member records will not be changed.
        </p>

        <div className="members-table-wrap">
          <table className="members-table plans-table">
            <thead>
              <tr>
                <th scope="col">Plan</th>
                <th scope="col">Duration</th>
                <th scope="col">Price</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => {
                const draft = drafts[plan.id] ?? {}
                const durationChanged = Number(draft.duration_months) !== Number(plan.duration_months)
                const priceChanged = Number(draft.price) !== Number(plan.price)
                const dirty = durationChanged || priceChanged

                return (
                  <tr key={plan.id}>
                    <td>
                      <strong className="plan-name">{plan.name}</strong>
                      {Number(plan.price) === 0 && <small className="plan-price-unset">Price not set</small>}
                    </td>
                    <td>
                      <label className="plan-input-group">
                        <input
                          aria-label={`${plan.name} duration in months`}
                          disabled={loadState !== 'ready' || savingId === plan.id}
                          max="120"
                          min="1"
                          onChange={(event) => updateDraft(plan.id, 'duration_months', event.target.value)}
                          step="1"
                          type="number"
                          value={draft.duration_months ?? ''}
                        />
                        <span>months</span>
                      </label>
                    </td>
                    <td>
                      <label className="plan-input-group plan-price-input">
                        <span aria-hidden="true">₹</span>
                        <input
                          aria-label={`${plan.name} price in Indian rupees`}
                          disabled={loadState !== 'ready' || savingId === plan.id}
                          min="0.01"
                          onChange={(event) => updateDraft(plan.id, 'price', event.target.value)}
                          step="0.01"
                          type="number"
                          value={draft.price ?? ''}
                        />
                      </label>
                      <small className="plan-saved-price">{formatCurrency(plan.price)}</small>
                    </td>
                    <td>
                      <button
                        className="secondary-button plan-save-button"
                        disabled={loadState !== 'ready' || savingId === plan.id || !dirty}
                        onClick={() => savePlan(plan)}
                        type="button"
                      >
                        {savingId === plan.id ? 'Saving…' : savedId === plan.id ? 'Saved' : 'Save'}
                      </button>
                      {rowErrors[plan.id] && (
                        <small className="plan-row-error" role="alert">{rowErrors[plan.id]}</small>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {loadState === 'loading' && <p className="table-message">Loading membership plans…</p>}
        {loadState === 'ready' && plans.length === 0 && (
          <p className="table-message">No plans were returned. Check the plans migration in Supabase.</p>
        )}
      </section>
    </div>
  )
}
