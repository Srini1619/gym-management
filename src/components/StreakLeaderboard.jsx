import { useEffect, useState } from 'react'
import { Flame, Trophy } from 'lucide-react'
import { getStreakBadge } from '../lib/streaks'
import './SmartGymSuite.css'

export default function StreakLeaderboard({ supabase, limit = 6 }) {
  const [rows, setRows] = useState([])
  const [state, setState] = useState(supabase ? 'loading' : 'unconfigured')

  useEffect(() => {
    if (!supabase) return undefined
    let cancelled = false
    supabase
      .rpc('get_streak_leaderboard', { p_limit: limit })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) {
          setState('unavailable')
          return
        }
        setRows(data ?? [])
        setState('ready')
      })
      .catch(() => {
        if (!cancelled) setState('unavailable')
      })
    return () => {
      cancelled = true
    }
  }, [supabase, limit])

  if (state === 'unavailable' || state === 'unconfigured') {
    return null
  }

  return (
    <section className="panel" aria-label="Consistency streak leaderboard">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">Consistency Club</p>
          <h2>Streak Leaderboard</h2>
        </div>
        <Trophy size={17} aria-hidden="true" style={{ color: '#5eead4' }} />
      </div>
      {state === 'loading' ? (
        <p className="table-message">Loading top streaks…</p>
      ) : rows.length === 0 ? (
        <p className="table-message">Punch in daily to climb the leaderboard.</p>
      ) : (
        <div className="smart-leaderboard-list">
          {rows.map((row, index) => {
            const badge = getStreakBadge(row.current_streak)
            return (
              <div className={`smart-leader-row${index < 3 ? ' is-top' : ''}`} key={row.member_id}>
                <span className="smart-leader-rank">{index + 1}</span>
                <div className="smart-leader-name">
                  <strong>{row.display_name}</strong>
                  <small>#{row.roll_number} · {badge.label}</small>
                </div>
                <div className="smart-leader-score">
                  <strong><Flame size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> {row.current_streak}d</strong>
                  <small>{row.visits_30d} visits / 30d</small>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
