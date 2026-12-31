import { useEffect, useState } from 'react'
import { CalendarDays, ClipboardCheck, Save } from 'lucide-react'
import {
  DEFAULT_PPL_EXERCISES,
  PPL_DAYS_META,
  isPplPlan,
  normalizePplData,
} from '../lib/workoutSchedule'
import '../Modules.css'

const PRESET_DIET = {
  ppl: 'High protein (1.6–2g/kg). Post-workout whey + eggs/paneer/chicken + rice & veggies. 3.5L water daily.',
  fat_loss: 'Calorie deficit (-400 kcal). Avoid sugary drinks, prioritize fiber & lean protein every meal.',
  strength: 'Balanced carbs pre-workout, 30g protein within 2h post-workout, 7–8h sleep for recovery.',
}

const FAT_LOSS_CIRCUIT = [
  'Treadmill Incline Walk — 15 min',
  'Goblet Squat — 3 x 15',
  'Push-ups — 3 x 12',
  'Lat Pulldown — 3 x 12',
  'Plank Hold — 3 x 45 sec',
]

function parseLines(text) {
  return String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export default function FitnessPlansPage({ supabase, userId }) {
  const [members, setMembers] = useState([])
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [planMode, setPlanMode] = useState('ppl')
  const [goal, setGoal] = useState('Muscle Gain')
  const [splitName, setSplitName] = useState('Push / Pull / Legs (Auto Schedule)')
  const [pushText, setPushText] = useState(DEFAULT_PPL_EXERCISES.push.join('\n'))
  const [pullText, setPullText] = useState(DEFAULT_PPL_EXERCISES.pull.join('\n'))
  const [legsText, setLegsText] = useState(DEFAULT_PPL_EXERCISES.legs.join('\n'))
  const [customText, setCustomText] = useState(FAT_LOSS_CIRCUIT.join('\n'))
  const [dietNotes, setDietNotes] = useState(PRESET_DIET.ppl)
  const [coachTip, setCoachTip] = useState('Focus on controlled reps and progressive overload every week.')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!supabase) return undefined
    let cancelled = false
    supabase
      .from('members')
      .select('id,full_name,roll_number,membership_plan')
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data, error: loadError }) => {
        if (cancelled) return
        if (loadError) {
          setError(loadError.message)
          return
        }
        setMembers(data ?? [])
        if (data?.[0]) setSelectedMemberId(data[0].id)
      })
    return () => {
      cancelled = true
    }
  }, [supabase])

  useEffect(() => {
    if (!supabase || !selectedMemberId) return undefined
    let cancelled = false
    supabase
      .from('member_fitness_plans')
      .select('goal,split_name,workout_days,diet_notes,coach_tip')
      .eq('member_id', selectedMemberId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return
        if (!data) {
          setPlanMode('ppl')
          setPushText(DEFAULT_PPL_EXERCISES.push.join('\n'))
          setPullText(DEFAULT_PPL_EXERCISES.pull.join('\n'))
          setLegsText(DEFAULT_PPL_EXERCISES.legs.join('\n'))
          return
        }
        setGoal(data.goal || 'Muscle Gain')
        setSplitName(data.split_name || 'Push / Pull / Legs (Auto Schedule)')
        if (isPplPlan(data.workout_days)) {
          const ppl = normalizePplData(data.workout_days)
          setPlanMode('ppl')
          setPushText(ppl.push.join('\n'))
          setPullText(ppl.pull.join('\n'))
          setLegsText(ppl.legs.join('\n'))
        } else if (Array.isArray(data.workout_days) && data.workout_days.length > 0) {
          setPlanMode('custom')
          setCustomText(data.workout_days.join('\n'))
        }
        setDietNotes(data.diet_notes || '')
        setCoachTip(data.coach_tip || '')
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [supabase, selectedMemberId])

  async function savePlan(event) {
    event.preventDefault()
    if (!supabase || !selectedMemberId) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      const workoutPayload =
        planMode === 'ppl'
          ? {
              mode: 'ppl',
              push: parseLines(pushText),
              pull: parseLines(pullText),
              legs: parseLines(legsText),
            }
          : parseLines(customText)

      const { error: saveError } = await supabase
        .from('member_fitness_plans')
        .upsert({
          member_id: selectedMemberId,
          goal: goal.trim() || 'General Fitness',
          split_name: splitName.trim() || 'Push / Pull / Legs',
          workout_days: workoutPayload,
          diet_notes: dietNotes.trim() || null,
          coach_tip: coachTip.trim() || null,
          updated_by: userId || null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'member_id' })
      if (saveError) throw new Error(saveError.message)
      setMessage(
        planMode === 'ppl'
          ? 'Auto Push / Pull / Legs assigned! Mon & Thu → Push · Tue & Fri → Pull · Wed & Sat → Legs · Sun → Rest.'
          : 'Custom workout & diet plan assigned to member portal!',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save workout plan.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dashboard-content settings-page">
      <section className="welcome-row">
        <div>
          <p className="panel-kicker">Coaching suite</p>
          <h1>Workout & Diet Plans</h1>
          <p className="welcome-subtitle">
            Customize Push / Pull / Legs exercises — Member Portal auto-switches by weekday (IST)!
          </p>
        </div>
      </section>

      <section className="panel settings-panel">
        <div className="settings-panel-heading">
          <span className="settings-panel-icon"><ClipboardCheck size={18} aria-hidden="true" /></span>
          <div>
            <p className="panel-kicker">Schedule mode</p>
            <h2>Auto Push / Pull / Legs or Custom List</h2>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button
            type="button"
            className={planMode === 'ppl' ? 'primary-button' : 'secondary-button'}
            onClick={() => {
              setPlanMode('ppl')
              setSplitName('Push / Pull / Legs (Auto Schedule)')
              setGoal('Muscle Gain')
              setDietNotes(PRESET_DIET.ppl)
            }}
          >
            <CalendarDays size={14} aria-hidden="true" />
            Auto PPL (Mon/Thu · Tue/Fri · Wed/Sat)
          </button>
          <button
            type="button"
            className={planMode === 'custom' ? 'primary-button' : 'secondary-button'}
            onClick={() => {
              setPlanMode('custom')
              setSplitName('Fat Loss Circuit')
              setGoal('Fat Loss')
              setDietNotes(PRESET_DIET.fat_loss)
            }}
          >
            Single Custom List
          </button>
        </div>

        {planMode === 'ppl' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginTop: 14 }}>
            {PPL_DAYS_META.map((day) => (
              <div
                key={day.key}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid rgb(20 184 166 / 32%)',
                  background: 'rgb(13 148 136 / 8%)',
                }}
              >
                <strong style={{ color: 'var(--color-cream)', fontSize: 12 }}>{day.label} — {day.days}</strong>
                <small style={{ display: 'block', color: 'var(--color-secondary)', fontSize: 9, marginTop: 2 }}>
                  {day.muscles}
                </small>
              </div>
            ))}
          </div>
        )}

        {error && <div className="data-notice data-notice-error" style={{ marginTop: 12 }} role="alert"><strong>{error}</strong></div>}
        {message && <div className="data-notice settings-success" style={{ marginTop: 12 }} role="status"><strong>{message}</strong></div>}

        <form className="member-form" onSubmit={savePlan} style={{ marginTop: 16 }}>
          <label className="form-field form-field-wide">
            <span>Select Member</span>
            <select value={selectedMemberId} onChange={(e) => setSelectedMemberId(e.target.value)} required>
              {members.length === 0 && <option value="">No members yet</option>}
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  #{m.roll_number} — {m.full_name} ({m.membership_plan})
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Goal</span>
            <input value={goal} onChange={(e) => setGoal(e.target.value)} required />
          </label>
          <label className="form-field">
            <span>Split Title</span>
            <input value={splitName} onChange={(e) => setSplitName(e.target.value)} required />
          </label>

          {planMode === 'ppl' ? (
            <>
              <label className="form-field form-field-wide">
                <span>PUSH Exercises — Auto shows on Monday & Thursday (one per line)</span>
                <textarea rows={5} value={pushText} onChange={(e) => setPushText(e.target.value)} />
              </label>
              <label className="form-field form-field-wide">
                <span>PULL Exercises — Auto shows on Tuesday & Friday (one per line)</span>
                <textarea rows={5} value={pullText} onChange={(e) => setPullText(e.target.value)} />
              </label>
              <label className="form-field form-field-wide">
                <span>LEGS Exercises — Auto shows on Wednesday & Saturday (one per line)</span>
                <textarea rows={5} value={legsText} onChange={(e) => setLegsText(e.target.value)} />
              </label>
            </>
          ) : (
            <label className="form-field form-field-wide">
              <span>Exercises (one per line — shown as daily checklist)</span>
              <textarea rows={6} value={customText} onChange={(e) => setCustomText(e.target.value)} />
            </label>
          )}

          <label className="form-field form-field-wide">
            <span>Diet & Nutrition Plan</span>
            <textarea rows={3} value={dietNotes} onChange={(e) => setDietNotes(e.target.value)} />
          </label>
          <label className="form-field form-field-wide">
            <span>Coach Tip</span>
            <input value={coachTip} onChange={(e) => setCoachTip(e.target.value)} />
          </label>
          <div className="dialog-actions form-field-wide">
            <button className="primary-button" disabled={saving || !selectedMemberId} type="submit">
              <Save size={14} aria-hidden="true" />
              {saving ? 'Saving…' : 'Assign schedule to member'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
