import { useMemo, useState } from 'react'
import { ArrowUpRight, Flame, Sparkles } from 'lucide-react'
import { formatCurrency } from '../lib/membership'
import { FITNESS_GOALS, recommendPlan } from '../lib/fitnessCalc'
import './SmartGymSuite.css'

export default function PlanRecommender({ plans = [] }) {
  const [heightCm, setHeightCm] = useState(172)
  const [weightKg, setWeightKg] = useState(70)
  const [goal, setGoal] = useState('muscle_gain')
  const [daysPerWeek, setDaysPerWeek] = useState(4)

  const rec = useMemo(
    () => recommendPlan({ heightCm, weightKg, goal, daysPerWeek }, plans),
    [heightCm, weightKg, goal, daysPerWeek, plans],
  )

  const joinHref = `/join?plan=${encodeURIComponent(rec.recommendedPlanName)}`
  const bmiPct = rec.bmi
    ? Math.min(Math.max(((rec.bmi.value - 15) / 22) * 100, 4), 96)
    : 50

  return (
    <section className="public-section public-reveal recommender-section" id="recommender" aria-labelledby="recommender-heading">
      <div className="public-section-label">
        <span>Smart Fit Finder</span>
        <h2>Find your ideal plan in 10 seconds.</h2>
      </div>

      <div className="recommender-grid">
        <div className="recommender-controls">
          <div className="recommender-slider-group">
            <label>
              <span>Height</span>
              <strong>{heightCm} cm</strong>
            </label>
            <input
              type="range"
              min="140"
              max="210"
              value={heightCm}
              onChange={(event) => setHeightCm(Number(event.target.value))}
            />
          </div>

          <div className="recommender-slider-group">
            <label>
              <span>Weight</span>
              <strong>{weightKg} kg</strong>
            </label>
            <input
              type="range"
              min="38"
              max="150"
              value={weightKg}
              onChange={(event) => setWeightKg(Number(event.target.value))}
            />
          </div>

          <div className="recommender-slider-group">
            <label>
              <span>Training days / week</span>
              <strong>{daysPerWeek} days</strong>
            </label>
            <input
              type="range"
              min="2"
              max="6"
              value={daysPerWeek}
              onChange={(event) => setDaysPerWeek(Number(event.target.value))}
            />
          </div>

          <div className="recommender-goals" role="group" aria-label="Choose fitness goal">
            {FITNESS_GOALS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={goal === item.id}
                className={`recommender-goal-chip${goal === item.id ? ' is-selected' : ''}`}
                onClick={() => setGoal(item.id)}
              >
                <strong>{item.label}</strong>
                <small>{item.summary}</small>
              </button>
            ))}
          </div>
        </div>

        <aside className="recommender-result" aria-live="polite">
          <div className="recommender-result-top">
            <span className="smart-live-pill tone-quiet">
              <Sparkles size={12} aria-hidden="true" />
              Tailored Match
            </span>
            {rec.bmi && (
              <span className={`recommender-bmi-tag tone-${rec.bmi.tone}`}>
                BMI {rec.bmi.value} · {rec.bmi.category}
              </span>
            )}
          </div>

          <div className="recommender-bmi-meter" aria-hidden="true">
            <div className="recommender-bmi-marker" style={{ left: `${bmiPct}%` }} />
          </div>

          <p className="recommender-kicker">Recommended Membership</p>
          <h3 className="recommender-plan-name">{rec.recommendedPlanName}</h3>
          {rec.recommendedPlan && Number(rec.recommendedPlan.price) > 0 && (
            <p className="recommender-plan-price">
              {formatCurrency(rec.recommendedPlan.price)}
              <span> / {rec.recommendedPlan.duration_months} mo</span>
            </p>
          )}
          <div className="recommender-split">
            <Flame size={14} aria-hidden="true" />
            <span>Suggested split: <strong>{rec.split}</strong></span>
          </div>
          <p className="recommender-reason">{rec.reason}</p>

          <a className="public-button public-button-gold recommender-cta" href={joinHref}>
            Start with {rec.recommendedPlanName}
            <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </aside>
      </div>
    </section>
  )
}
