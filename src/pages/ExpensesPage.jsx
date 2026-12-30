import { useEffect, useState } from 'react'
import { Plus, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { formatCurrency, formatDate, localDateISO } from '../lib/membership'
import '../Modules.css'
import './PaymentsPage.css'

const CATEGORIES = [
  { value: 'rent', label: 'Rent' },
  { value: 'electricity', label: 'EB / Electricity' },
  { value: 'salary', label: 'Trainer Salary' },
  { value: 'equipment', label: 'Equipment' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'supplements', label: 'Supplements' },
  { value: 'other', label: 'Other' },
]

const EMPTY_PROFIT = {
  cash_income: 0,
  upi_income: 0,
  other_income: 0,
  total_income: 0,
  total_expenses: 0,
  net_profit: 0,
}

export default function ExpensesPage({ supabase, userId }) {
  const today = localDateISO()
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7))
  const [summary, setSummary] = useState(EMPTY_PROFIT)
  const [expenses, setExpenses] = useState([])
  const [state, setState] = useState(supabase ? 'loading' : 'unconfigured')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('rent')
  const [amount, setAmount] = useState('')
  const [expenseDate, setExpenseDate] = useState(today)
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [notes, setNotes] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!supabase) return undefined
    let cancelled = false
    const monthStart = `${selectedMonth}-01`
    const [year, month] = selectedMonth.split('-').map(Number)
    const nextDate = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)

    Promise.all([
      supabase.rpc('get_profit_summary', { p_month: monthStart }),
      supabase
        .from('gym_expenses')
        .select('id,title,category,amount,expense_date,payment_method,notes')
        .gte('expense_date', monthStart)
        .lt('expense_date', nextDate)
        .order('expense_date', { ascending: false })
        .order('created_at', { ascending: false }),
    ])
      .then(([profitRes, expRes]) => {
        if (cancelled) return
        if (profitRes.error || expRes.error) {
          setError(
            profitRes.error?.message ||
              expRes.error?.message ||
              'Apply migration 20261230000013_gym_expenses.sql in Supabase.',
          )
          setState('error')
          return
        }
        setSummary(profitRes.data?.[0] ?? EMPTY_PROFIT)
        setExpenses(expRes.data ?? [])
        setError('')
        setState('ready')
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load expenses.')
          setState('error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase, selectedMonth, refreshKey])

  async function addExpense(event) {
    event.preventDefault()
    if (!supabase) return
    const num = Number(amount)
    if (!title.trim() || !Number.isFinite(num) || num <= 0) {
      setError('Enter a valid expense title and amount greater than zero.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { error: insertError } = await supabase.from('gym_expenses').insert({
        title: title.trim(),
        category,
        amount: num,
        expense_date: expenseDate,
        payment_method: paymentMethod,
        notes: notes.trim() || null,
        created_by: userId || null,
      })
      if (insertError) throw new Error(insertError.message)
      setTitle('')
      setAmount('')
      setNotes('')
      setRefreshKey((k) => k + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save expense.')
    } finally {
      setSaving(false)
    }
  }

  async function deleteExpense(item) {
    if (!window.confirm(`Delete expense "${item.title}" (${formatCurrency(item.amount)})?`)) return
    const { error: delError } = await supabase.from('gym_expenses').delete().eq('id', item.id)
    if (delError) {
      setError(delError.message)
      return
    }
    setRefreshKey((k) => k + 1)
  }

  const netProfit = Number(summary.net_profit) || 0
  const isProfit = netProfit >= 0

  return (
    <div className="dashboard-content payment-page">
      <section className="welcome-row payment-welcome">
        <div>
          <p className="panel-kicker">Owner Finance</p>
          <h1>Expenses & Net Profit</h1>
          <p className="welcome-subtitle">Track Rent, EB, Salary & Equipment against Cash + GPay income.</p>
        </div>
        <label className="attendance-date-field attendance-month-field">
          <span>Month</span>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
          />
        </label>
      </section>

      {error && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Expenses data issue.</strong>
          <span>{error}</span>
        </div>
      )}

      <section className="payment-summary payment-summary-4" aria-label="Monthly profit summary">
        <article className="metric-card payment-summary-card">
          <div className="metric-heading">
            <span>Total Income</span>
            <span className="metric-icon metric-icon-green"><TrendingUp size={16} /></span>
          </div>
          <p className="metric-value">{state === 'ready' ? formatCurrency(summary.total_income) : '—'}</p>
          <p className="metric-footnote">
            Cash {formatCurrency(summary.cash_income)} · UPI {formatCurrency(summary.upi_income)}
          </p>
        </article>

        <article className="metric-card payment-summary-card">
          <div className="metric-heading">
            <span>Total Expenses</span>
            <span className="metric-icon metric-icon-gold"><TrendingDown size={16} /></span>
          </div>
          <p className="metric-value">{state === 'ready' ? formatCurrency(summary.total_expenses) : '—'}</p>
          <p className="metric-footnote">{expenses.length} recorded expense{expenses.length === 1 ? '' : 's'}</p>
        </article>

        <article className="metric-card payment-summary-card" style={{ borderColor: isProfit ? 'rgb(34 197 94 / 45%)' : 'rgb(244 63 94 / 45%)' }}>
          <div className="metric-heading">
            <span>Real Net Profit</span>
            <span className="metric-icon"><Wallet size={16} /></span>
          </div>
          <p className="metric-value" style={{ color: isProfit ? '#4ade80' : '#fb7185' }}>
            {state === 'ready' ? formatCurrency(netProfit) : '—'}
          </p>
          <p className="metric-footnote">Income − Expenses</p>
        </article>

        <article className="metric-card payment-summary-card">
          <div className="metric-heading">
            <span>Profit Margin</span>
            <span className="metric-icon"><TrendingUp size={16} /></span>
          </div>
          <p className="metric-value">
            {state === 'ready' && Number(summary.total_income) > 0
              ? `${Math.round((netProfit / Number(summary.total_income)) * 100)}%`
              : '—'}
          </p>
          <p className="metric-footnote">Of monthly collections</p>
        </article>
      </section>

      <section className="panel" style={{ padding: 20 }}>
        <div className="payment-toolbar" style={{ marginBottom: 12 }}>
          <div>
            <p className="panel-kicker">Add expense</p>
            <h2>Log gym cost</h2>
          </div>
        </div>
        <form className="member-form" onSubmit={addExpense}>
          <label className="form-field">
            <span>Title</span>
            <input
              placeholder="e.g. Monthly Rent"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label className="form-field">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          <label className="form-field">
            <span>Amount (₹)</span>
            <input
              type="number"
              min="1"
              step="0.01"
              placeholder="15000"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="form-field">
            <span>Date</span>
            <input type="date" required value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
          </label>
          <label className="form-field">
            <span>Paid via</span>
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
              <option value="cash">Cash</option>
              <option value="upi">GPay / UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
            </select>
          </label>
          <label className="form-field">
            <span>Note <small>Optional</small></span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Bill ref / vendor" />
          </label>
          <div className="dialog-actions form-field-wide">
            <button className="primary-button" disabled={saving} type="submit">
              <Plus size={14} aria-hidden="true" />
              {saving ? 'Saving…' : 'Add expense'}
            </button>
          </div>
        </form>
      </section>

      <section className="panel payment-history-panel">
        <div className="payment-toolbar">
          <div>
            <p className="panel-kicker">Monthly log</p>
            <h2>Expense history</h2>
          </div>
        </div>
        <div className="members-table-wrap">
          <table className="members-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Expense</th>
                <th>Category</th>
                <th>Method</th>
                <th>Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {expenses.map((item) => (
                <tr key={item.id}>
                  <td>{formatDate(item.expense_date)}</td>
                  <td>
                    <strong>{item.title}</strong>
                    {item.notes && <small className="payment-source-note">{item.notes}</small>}
                  </td>
                  <td>{CATEGORIES.find((c) => c.value === item.category)?.label ?? item.category}</td>
                  <td>{item.payment_method === 'upi' ? 'GPay / UPI' : item.payment_method}</td>
                  <td className="table-fee">{formatCurrency(item.amount)}</td>
                  <td>
                    <button
                      aria-label={`Delete ${item.title}`}
                      className="icon-button delete-action"
                      onClick={() => deleteExpense(item)}
                      type="button"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {state === 'ready' && expenses.length === 0 && (
          <p className="table-message">No expenses logged for this month yet.</p>
        )}
      </section>
    </div>
  )
}
