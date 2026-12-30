import { useEffect, useState } from 'react'
import { ClipboardCheck, Save } from 'lucide-react'
import '../Modules.css'

const PRESETS = [
  {
    name: 'Push / Pull / Legs',
    goal: 'Muscle Gain',
    exercises: [
      'Bench Press — 4 x 8',
      'Incline Dumbbell Press — 3 x 10',
      'Shoulder Press — 3 x 10',
      'Lateral Raises — 3 x 15',
      'Tricep Rope Pushdown — 3 x 12',
    ],
    diet: 'High protein (1.6–2g/kg). Post-workout whey + eggs/paneer/chicken + rice & veggies. 3.5L water daily.',
  },
  {
    name: 'Fat Loss Circuit',
    goal: 'Fat Loss',
    exercises: [
      'Treadmill Incline Walk — 15 min',
      'Goblet Squat — 3 x 15',
      'Push-ups — 3 x 12',
      'Lat Pulldown — 3 x 12',
      'Plank Hold — 3 x 45 sec',
    ],
    diet: 'Calorie deficit (-400 kcal). Avoid sugary drinks, prioritize fiber & lean protein every meal.',
  },
  {
    name: 'Full Body Strength',
    goal: 'Strength',
    exercises: [
      'Barbell Squat — 4 x 6',
      'Romanian Deadlift — 3 x 8',
      'Barbell Row — 3 x 8',
      'Overhead Press — 3 x 8',
      'Hanging Knee Raises — 3 x 12',
    ],
    diet: 'Balanced carbs pre-workout, 30g protein within 2h post-workout, 7–8h sleep for recovery.',
  },
]

export default function FitnessPlansPage({ supabase, userId }) {
  const [members, setMembers] = useState([])
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [goal, setGoal] = useState('Muscle Gain')
  const [splitName, setSplitName] = useState('Push / Pull / Legs')
  const [exercisesText, setExercisesText] = useState(PRESETS[0].exercises.join('\n'))
  const [dietNotes, setDietNotes] = useState(PRESETS[0].diet)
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
        if (data?.[0]) {
          setSelectedMemberId(data[0].id)
        }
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
        if (cancelled || !data) return
        setGoal(data.goal || 'Muscle Gain')
        setSplitName(data.split_name || 'Full Body')
        const list = Array.isArray(data.workout_days) ? data.workout_days : []
        if (list.length > 0) {
          setExercisesText(list.join('\n'))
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
      const items = exercisesText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
      const { error: saveError } = await supabase
        .from('member_fitness_plans')
        .upsert({
          member_id: selectedMemberId,
          goal: goal.trim() || 'General Fitness',
          split_name: splitName.trim() || 'Full Body',
          workout_days: items,
          diet_notes: dietNotes.trim() || null,
          coach_tip: coachTip.trim() || null,
          updated_by: userId || null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'member_id' })
      if (saveError) throw new Error(saveError.message)
      setMessage('Workout & diet plan assigned! Member can tick exercises live in Member Portal.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Apply migration 20261230000012_smart_gym_suite.sql first.')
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
          <p className="welcome-subtitle">Assign daily workouts and nutrition guides straight to any Member Portal.</p>
        </div>
      </section>

      <section className="panel settings-panel">
        <div className="settings-panel-heading">
          <span className="settings-panel-icon"><ClipboardCheck size={18} aria-hidden="true" /></span>
          <div>
            <p className="panel-kicker">Quick templates</p>
            <h2>Apply preset or customize</h2>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {PRESETS.map((preset) => (
            <button
              key={preset.name}
              type="button"
              className="secondary-button"
              onClick={() => {
                setSplitName(preset.name)
                setGoal(preset.goal)
                setExercisesText(preset.exercises.join('\n'))
                setDietNotes(preset.diet)
              }}
            >
              {preset.name}
            </button>
          ))}
        </div>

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
            <span>Workout Split Name</span>
            <input value={splitName} onChange={(e) => setSplitName(e.target.value)} required />
          </label>
          <label className="form-field form-field-wide">
            <span>Today&apos;s Exercises (one per line — shown as interactive checklist)</span>
            <textarea rows={6} value={exercisesText} onChange={(e) => setExercisesText(e.target.value)} />
          </label>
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
              {saving ? 'Saving…' : 'Assign plan to member'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
