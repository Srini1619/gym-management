import { useEffect, useState } from 'react'
import { Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { formatDate, localDateISO } from '../lib/membership'
import './SmartGymSuite.css'

function Sparkline({ points, label }) {
  if (!points || points.length < 2) {
    return null
  }
  const values = points.map((p) => p.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, 0.5)
  const w = 280
  const h = 68
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * w
    const y = h - ((p.value - min) / span) * (h - 14) - 7
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const line = coords.join(' ')
  const area = `0,${h} ${line} ${w},${h}`

  return (
    <svg className="progress-sparkline" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <defs>
        <linearGradient id="cobaltSpark" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polygon points={area} fill="url(#cobaltSpark)" />
      <polyline points={line} fill="none" stroke="#3B82F6" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => {
        const [x, y] = coords[i].split(',')
        return <circle key={p.date + i} cx={x} cy={y} r="3" fill="#EAF1FB" stroke="#2563EB" strokeWidth="1.5" />
      })}
    </svg>
  )
}

export default function ProgressTracker({ supabase, memberId }) {
  const [logs, setLogs] = useState([])
  const [state, setState] = useState(supabase ? 'loading' : 'unconfigured')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [logDate, setLogDate] = useState(localDateISO())
  const [weightKg, setWeightKg] = useState('')
  const [waistCm, setWaistCm] = useState('')
  const [benchKg, setBenchKg] = useState('')
  const [squatKg, setSquatKg] = useState('')
  const [deadliftKg, setDeadliftKg] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!supabase || !memberId) return undefined
    let cancelled = false
    supabase
      .from('member_progress_logs')
      .select('id,log_date,weight_kg,waist_cm,bench_kg,squat_kg,deadlift_kg,notes')
      .eq('member_id', memberId)
      .order('log_date', { ascending: false })
      .limit(30)
      .then(({ data, error: loadError }) => {
        if (cancelled) return
        if (loadError) {
          setError('Apply migration 20261230000012_smart_gym_suite.sql to enable Progress Tracker.')
          setState('unavailable')
          return
        }
        setLogs(data ?? [])
        setError('')
        setState('ready')
      })
      .catch(() => {
        if (!cancelled) setState('unavailable')
      })
    return () => {
      cancelled = true
    }
  }, [supabase, memberId, refreshKey])

  async function addLog(event) {
    event.preventDefault()
    if (!weightKg && !waistCm && !benchKg && !squatKg && !deadliftKg) {
      setError('Enter at least one measurement (weight, waist, or PR).')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { error: insertError } = await supabase
        .from('member_progress_logs')
        .insert({
          member_id: memberId,
          log_date: logDate,
          weight_kg: weightKg ? Number(weightKg) : null,
          waist_cm: waistCm ? Number(waistCm) : null,
          bench_kg: benchKg ? Number(benchKg) : null,
          squat_kg: squatKg ? Number(squatKg) : null,
          deadlift_kg: deadliftKg ? Number(deadliftKg) : null,
        })
      if (insertError) throw new Error(insertError.message)
      setWeightKg('')
      setWaistCm('')
      setBenchKg('')
      setSquatKg('')
      setDeadliftKg('')
      setRefreshKey((k) => k + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save progress log.')
    } finally {
      setSaving(false)
    }
  }

  async function removeLog(id) {
    const { error: delError } = await supabase.from('member_progress_logs').delete().eq('id', id)
    if (!delError) {
      setRefreshKey((k) => k + 1)
    }
  }

  const weightPoints = [...logs]
    .filter((l) => l.weight_kg !== null)
    .reverse()
    .map((l) => ({ date: l.log_date, value: Number(l.weight_kg) }))
  const latestWeight = weightPoints[weightPoints.length - 1]?.value
  const firstWeight = weightPoints[0]?.value
  const weightDelta = latestWeight !== undefined && firstWeight !== undefined
    ? Number((latestWeight - firstWeight).toFixed(1))
    : null

  return (
    <section className="panel" aria-labelledby="progress-heading">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Transformation Log</p>
          <h2 id="progress-heading">Body Progress & PR Tracker</h2>
        </div>
        {weightDelta !== null && weightPoints.length >= 2 && (
          <span className="smart-live-pill tone-moderate">
            {weightDelta <= 0 ? <TrendingDown size={12} /> : <TrendingUp size={12} />}
            {weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg
          </span>
        )}
      </div>

      {state === 'unavailable' && error && (
        <div className="data-notice" role="status"><span>{error}</span></div>
      )}

      {state === 'ready' && (
        <>
          {weightPoints.length >= 2 && (
            <div style={{ marginBottom: 14 }}>
              <Sparkline points={weightPoints} label="Body weight trend" />
            </div>
          )}

          <form onSubmit={addLog} style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
            <div className="progress-form-grid">
              <label className="form-field">
                <span>Date</span>
                <input type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} required />
              </label>
              <label className="form-field">
                <span>Weight (kg)</span>
                <input type="number" step="0.1" min="20" max="350" placeholder="72.5" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} />
              </label>
              <label className="form-field">
                <span>Waist (cm)</span>
                <input type="number" step="0.5" min="40" max="250" placeholder="82" value={waistCm} onChange={(e) => setWaistCm(e.target.value)} />
              </label>
              <label className="form-field">
                <span>Bench PR (kg)</span>
                <input type="number" step="0.5" min="0" max="500" placeholder="80" value={benchKg} onChange={(e) => setBenchKg(e.target.value)} />
              </label>
              <label className="form-field">
                <span>Squat PR (kg)</span>
                <input type="number" step="0.5" min="0" max="600" placeholder="110" value={squatKg} onChange={(e) => setSquatKg(e.target.value)} />
              </label>
              <label className="form-field">
                <span>Deadlift PR (kg)</span>
                <input type="number" step="0.5" min="0" max="700" placeholder="140" value={deadliftKg} onChange={(e) => setDeadliftKg(e.target.value)} />
              </label>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button" disabled={saving} type="submit" style={{ justifySelf: 'start' }}>
              <Plus size={14} aria-hidden="true" />
              {saving ? 'Saving…' : 'Log progress'}
            </button>
          </form>

          {logs.length === 0 ? (
            <p className="table-message">Log your first weight or PR to unlock your progress chart.</p>
          ) : (
            <div className="members-table-wrap">
              <table className="members-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Weight</th>
                    <th>Waist</th>
                    <th>Bench / Squat / DL</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {logs.slice(0, 8).map((log) => (
                    <tr key={log.id}>
                      <td>{formatDate(log.log_date)}</td>
                      <td>{log.weight_kg ? `${log.weight_kg} kg` : '—'}</td>
                      <td>{log.waist_cm ? `${log.waist_cm} cm` : '—'}</td>
                      <td>{[log.bench_kg, log.squat_kg, log.deadlift_kg].map((v) => (v ? `${v}kg` : '—')).join(' / ')}</td>
                      <td>
                        <button
                          aria-label="Delete progress entry"
                          className="icon-button delete-action"
                          onClick={() => removeLog(log.id)}
                          type="button"
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
