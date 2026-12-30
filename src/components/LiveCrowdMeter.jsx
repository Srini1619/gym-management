import { useEffect, useState } from 'react'
import { Activity, RefreshCw, UsersRound } from 'lucide-react'
import { getCrowdLevel } from '../lib/streaks'
import './SmartGymSuite.css'

const EMPTY_CROWD = {
  capacity: 40,
  currently_inside: 0,
  today_total: 0,
  hourly_traffic: [],
}

function formatHour(hr) {
  if (hr === 0) return '12a'
  if (hr === 12) return '12p'
  return hr > 12 ? `${hr - 12}p` : `${hr}a`
}

export default function LiveCrowdMeter({ supabase, compact = false }) {
  const [data, setData] = useState(EMPTY_CROWD)
  const [state, setState] = useState(supabase ? 'loading' : 'unconfigured')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!supabase) {
      return undefined
    }
    let cancelled = false
    supabase
      .rpc('get_live_crowd_status')
      .then(({ data: result, error }) => {
        if (cancelled) return
        if (error || !result) {
          setState('unavailable')
          return
        }
        setData(result)
        setState('ready')
      })
      .catch(() => {
        if (!cancelled) setState('unavailable')
      })
    return () => {
      cancelled = true
    }
  }, [supabase, refreshKey])

  const level = getCrowdLevel(data.currently_inside, data.capacity)
  const hourly = Array.isArray(data.hourly_traffic) ? data.hourly_traffic : []
  const maxVisits = Math.max(...hourly.map((item) => Number(item.visits) || 0), 1)

  if (state === 'unconfigured' || state === 'unavailable') {
    return null
  }

  return (
    <section
      className={`smart-crowd-card${compact ? ' is-compact' : ''}`}
      aria-label="Live gym floor crowd meter"
    >
      <div className="smart-crowd-head">
        <div className="smart-crowd-title-row">
          <span className={`smart-live-pill tone-${level.tone}`}>
            <span className="smart-live-dot" aria-hidden="true" />
            {state === 'loading' ? 'Checking floor…' : level.label}
          </span>
          <h3>Live Gym Floor</h3>
        </div>
        <button
          aria-label="Refresh live gym crowd"
          className="smart-icon-refresh"
          onClick={() => setRefreshKey((k) => k + 1)}
          type="button"
        >
          <RefreshCw size={13} aria-hidden="true" />
        </button>
      </div>

      <div className="smart-crowd-metrics">
        <div className="smart-crowd-count">
          <strong>{state === 'loading' ? '—' : data.currently_inside}</strong>
          <span>/ {data.capacity} inside now</span>
        </div>
        <div className="smart-crowd-side">
          <UsersRound size={14} aria-hidden="true" />
          <span>{data.today_total} checked in today</span>
        </div>
      </div>

      <div className="smart-crowd-bar-track" role="progressbar" aria-valuenow={level.percent} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`smart-crowd-bar-fill tone-${level.tone}`}
          style={{ width: `${Math.max(level.percent, data.currently_inside > 0 ? 6 : 0)}%` }}
        />
      </div>

      {!compact && hourly.length > 0 && (
        <div className="smart-hourly-wrap">
          <div className="smart-hourly-caption">
            <Activity size={12} aria-hidden="true" />
            <span>Peak hours (30-day check-in trend)</span>
          </div>
          <div className="smart-hourly-bars" role="img" aria-label="Hourly gym traffic bars">
            {hourly.map((item) => {
              const heightPct = Math.max(Math.round(((Number(item.visits) || 0) / maxVisits) * 100), 6)
              return (
                <div className="smart-hourly-col" key={item.hour} title={`${formatHour(item.hour)}: ${item.visits} check-ins`}>
                  <div className="smart-hourly-bar" style={{ height: `${heightPct}%` }} />
                  {item.hour % 3 === 0 && <small>{formatHour(item.hour)}</small>}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
