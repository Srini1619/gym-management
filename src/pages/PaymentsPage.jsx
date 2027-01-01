import { useEffect, useMemo, useState } from 'react'
import {
  Banknote,
  CalendarDays,
  CreditCard,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  WalletCards,
  X,
  Zap,
} from 'lucide-react'
import UpiQrCard from '../components/UpiQrCard'
import { formatCurrency, formatDate, localDateISO } from '../lib/membership'
import { PAYMENT_METHODS, paymentAmountError } from '../lib/payments'
import { loadRazorpayCheckoutScript } from '../lib/upi'
import { buildInvoiceEmailData } from '../lib/whatsapp'
import '../Modules.css'
import './PaymentsPage.css'

const PAGE_SIZE = 50
const PAYMENT_COLUMNS =
  'id,receipt_number,member_id,member_name,roll_number,membership_plan,membership_start_date,membership_end_date,amount,payment_date,method,notes,created_at'
const PAYMENT_COLUMNS_WITH_TX = `${PAYMENT_COLUMNS},transaction_id`

const emptySummary = {
  pending_fees: 0,
  collected_today: 0,
  monthly_revenue: 0,
}

const emptyMethodTotals = {
  cash_today: 0,
  cash_month: 0,
  cash_count: 0,
  upi_today: 0,
  upi_month: 0,
  upi_count: 0,
  other_month: 0,
}

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function receiptFromPayment(payment) {
  return {
    ...payment,
    payment_id: payment.payment_id ?? payment.id,
  }
}

function paymentSourceLabel(payment) {
  if (payment.method === 'cash') {
    return 'Manual Cash'
  }
  if (payment.method === 'upi') {
    if (String(payment.notes ?? '').includes('Razorpay')) {
      return 'Auto (Razorpay)'
    }
    if (String(payment.notes ?? '').includes('UTR')) {
      return 'UPI Verified'
    }
    return 'UPI Entry'
  }
  return 'Recorded'
}

export default function PaymentsPage({ supabase }) {
  const today = localDateISO()
  const [summary, setSummary] = useState(emptySummary)
  const [methodTotals, setMethodTotals] = useState(emptyMethodTotals)
  const [summaryState, setSummaryState] = useState(supabase ? 'loading' : 'unconfigured')
  const [summaryError, setSummaryError] = useState('')
  const [upiSettings, setUpiSettings] = useState(null)
  const [balances, setBalances] = useState([])
  const [balancePage, setBalancePage] = useState(0)
  const [balanceHasMore, setBalanceHasMore] = useState(false)
  const [balanceState, setBalanceState] = useState(supabase ? 'loading' : 'unconfigured')
  const [balanceError, setBalanceError] = useState('')
  const [search, setSearch] = useState('')
  const [payments, setPayments] = useState([])
  const [paymentPage, setPaymentPage] = useState(0)
  const [paymentHasMore, setPaymentHasMore] = useState(false)
  const [paymentState, setPaymentState] = useState(supabase ? 'loading' : 'unconfigured')
  const [paymentError, setPaymentError] = useState('')
  const [historyFilter, setHistoryFilter] = useState('all')
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7))
  const [dailyCollections, setDailyCollections] = useState([])
  const [reportState, setReportState] = useState(supabase ? 'loading' : 'unconfigured')
  const [reportError, setReportError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [paymentTarget, setPaymentTarget] = useState(null)
  const [scannerTarget, setScannerTarget] = useState(null)
  const [scannerBusy, setScannerBusy] = useState(false)
  const [scannerMessage, setScannerMessage] = useState('')
  const [scannerError, setScannerError] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentDate, setPaymentDate] = useState(today)
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [paymentNotes, setPaymentNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const [receipt, setReceipt] = useState(null)

  useEffect(() => {
    if (!supabase) {
      return undefined
    }
    let cancelled = false
    supabase
      .from('gym_public_settings')
      .select('upi_id,upi_payee_name,razorpay_enabled,razorpay_key_id')
      .eq('id', true)
      .maybeSingle()
      .then(async ({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          const fallback = await supabase
            .from('gym_public_settings')
            .select('upi_id,upi_payee_name')
            .eq('id', true)
            .maybeSingle()
          if (!cancelled && !fallback.error) {
            setUpiSettings(fallback.data)
          }
          return
        }
        setUpiSettings(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [supabase, refreshKey])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadSummary() {
      setSummaryState('loading')
      setSummaryError('')

      try {
        const [{ data, error }, totalsResult] = await Promise.all([
          supabase.rpc('get_payment_summary', { p_as_of: today }),
          supabase.rpc('get_payment_method_totals', { p_as_of: today }),
        ])
        if (error) {
          throw new Error(error.message)
        }
        if (!data?.[0]) {
          throw new Error('The payment summary returned no data.')
        }
        if (!cancelled) {
          setSummary(data[0])
          if (!totalsResult.error && totalsResult.data?.[0]) {
            setMethodTotals(totalsResult.data[0])
          } else {
            setMethodTotals(emptyMethodTotals)
          }
          setSummaryState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setSummaryError(errorText(error, 'The payment summary could not be loaded.'))
          setSummaryState('error')
        }
      }
    }

    loadSummary()
    return () => {
      cancelled = true
    }
  }, [supabase, today, refreshKey])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      setBalanceState('loading')
      setBalanceError('')

      try {
        const { data, error } = await supabase.rpc('get_payment_balances', {
          p_search: search.trim(),
          p_limit: PAGE_SIZE,
          p_offset: balancePage * PAGE_SIZE,
        })
        if (error) {
          throw new Error(error.message)
        }

        if (!cancelled) {
          const pageRows = data ?? []
          setBalances((current) =>
            balancePage === 0 ? pageRows : [...current, ...pageRows],
          )
          setBalanceHasMore(pageRows.length === PAGE_SIZE)
          setBalanceState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setBalanceError(errorText(error, 'Member balances could not be loaded.'))
          setBalanceState('error')
        }
      }
    }, 180)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [supabase, search, balancePage, refreshKey])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      setPaymentState('loading')
      setPaymentError('')

      try {
        let query = await supabase
          .from('payments')
          .select(PAYMENT_COLUMNS_WITH_TX)
          .order('payment_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(paymentPage * PAGE_SIZE, (paymentPage + 1) * PAGE_SIZE - 1)
        if (query.error) {
          query = await supabase
            .from('payments')
            .select(PAYMENT_COLUMNS)
            .order('payment_date', { ascending: false })
            .order('created_at', { ascending: false })
            .range(paymentPage * PAGE_SIZE, (paymentPage + 1) * PAGE_SIZE - 1)
        }
        if (query.error) {
          throw new Error(query.error.message)
        }

        if (!cancelled) {
          const pageRows = query.data ?? []
          setPayments((current) =>
            paymentPage === 0 ? pageRows : [...current, ...pageRows],
          )
          setPaymentHasMore(pageRows.length === PAGE_SIZE)
          setPaymentState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setPaymentError(errorText(error, 'Payment history could not be loaded.'))
          setPaymentState('error')
        }
      }
    }, 120)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [supabase, paymentPage, refreshKey])

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadDailyCollections() {
      setReportState('loading')
      setReportError('')

      try {
        const { data, error } = await supabase.rpc('get_daily_payment_collections', {
          p_month: `${selectedMonth}-01`,
        })
        if (error) {
          throw new Error(error.message)
        }

        if (!cancelled) {
          setDailyCollections(data ?? [])
          setReportState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setReportError(errorText(error, 'The monthly collection report could not be loaded.'))
          setReportState('error')
        }
      }
    }

    loadDailyCollections()
    return () => {
      cancelled = true
    }
  }, [supabase, selectedMonth, refreshKey])

  const filteredPayments = useMemo(() => {
    if (historyFilter === 'all') {
      return payments
    }
    if (historyFilter === 'other') {
      return payments.filter((payment) => payment.method !== 'cash' && payment.method !== 'upi')
    }
    return payments.filter((payment) => payment.method === historyFilter)
  }, [historyFilter, payments])

  const cashTotalLoaded = useMemo(
    () => payments.filter((p) => p.method === 'cash').reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments],
  )
  const upiTotalLoaded = useMemo(
    () => payments.filter((p) => p.method === 'upi').reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments],
  )

  function openCashPayment(member) {
    setPaymentTarget(member)
    setPaymentAmount(Number(member.balance_due).toFixed(2))
    setPaymentDate(today)
    setPaymentMethod('cash')
    setPaymentNotes('')
    setActionError('')
  }

  function openGpayScanner(member) {
    setScannerTarget(member)
    setScannerError('')
    setScannerMessage('')
  }

  function refreshAll() {
    setBalancePage(0)
    setPaymentPage(0)
    setRefreshKey((current) => current + 1)
  }

  async function startRazorpayForMember(member) {
    if (!supabase || !member) {
      return
    }
    setScannerBusy(true)
    setScannerError('')
    setScannerMessage('')
    try {
      const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
        body: {
          orderType: 'member_dues',
          memberId: member.member_id,
          amount: Number(member.balance_due),
        },
      })
      if (error) {
        throw new Error(error.message || 'Could not start Razorpay checkout.')
      }
      if (!data?.orderId || !data?.keyId) {
        throw new Error(data?.error || 'Razorpay order details were incomplete.')
      }

      const Razorpay = await loadRazorpayCheckoutScript()
      const checkout = new Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || 'INR',
        name: upiSettings?.upi_payee_name || 'The Royal Fitness Manager',
        description: `Member #${member.roll_number} - ${member.membership_plan}`,
        order_id: data.orderId,
        prefill: {
          name: member.full_name,
          contact: member.phone_number,
        },
        theme: { color: '#0d9488' },
        handler() {
          setScannerMessage('Payment received! Webhook will auto-record this GPay / UPI payment in a few seconds.')
          setTimeout(refreshAll, 2500)
        },
      })
      checkout.open()
    } catch (error) {
      setScannerError(errorText(error, 'Could not launch Razorpay GPay / UPI checkout.'))
    } finally {
      setScannerBusy(false)
    }
  }

  async function recordPayment(event) {
    event.preventDefault()
    if (!paymentTarget || !supabase) {
      return
    }

    const validationError = paymentAmountError(paymentAmount, paymentTarget.balance_due)
    if (validationError) {
      setActionError(validationError)
      return
    }

    setSaving(true)
    setActionError('')

    try {
      const { data, error } = await supabase.rpc('record_member_payment', {
        p_member_id: paymentTarget.member_id,
        p_amount: Number(paymentAmount),
        p_payment_date: paymentDate,
        p_method: paymentMethod,
        p_notes: paymentNotes.trim() || null,
      })
      if (error) {
        throw new Error(error.message)
      }

      const savedPayment = Array.isArray(data) ? data[0] : data
      if (!savedPayment) {
        throw new Error('The database did not return the saved payment receipt.')
      }

      // Free ₹0 notifications: owner payment email alert + optional member invoice email
      supabase.functions.invoke('send-email-notification', {
        body: {
          eventType: 'owner_payment_alert',
          data: {
            memberName: savedPayment.member_name,
            plan: savedPayment.membership_plan,
            amount: Number(savedPayment.amount),
            receiptNumber: savedPayment.receipt_number,
          },
        },
      }).catch(() => {})

      let whatsappMessage = 'Payment recorded. Free invoice link is ready below.'
      let recipientEmail = String(paymentTarget.email ?? '').trim()
      if (!recipientEmail) {
        const { data: contactRow } = await supabase
          .from('members')
          .select('email')
          .eq('id', savedPayment.member_id)
          .maybeSingle()
        recipientEmail = String(contactRow?.email ?? '').trim()
      }
      if (recipientEmail) {
        let invoicePayload = {
          memberName: savedPayment.member_name,
          rollNumber: savedPayment.roll_number,
          plan: savedPayment.membership_plan,
          amountPaid: Number(savedPayment.amount),
          receiptNumber: savedPayment.receipt_number,
          invoiceUrl: `${window.location.origin}/invoice/${encodeURIComponent(savedPayment.member_id)}`,
        }
        try {
          const { data: invoice } = await supabase.rpc('get_public_invoice', {
            p_member_id: savedPayment.member_id,
          })
          if (invoice?.member) {
            invoicePayload = buildInvoiceEmailData(
              invoice,
              window.location.origin,
              savedPayment.receipt_number,
            )
          }
        } catch {
          // Fall back to the receipt snapshot if the RPC lookup fails
        }
        supabase.functions.invoke('send-email-notification', {
          body: {
            to: recipientEmail,
            eventType: 'invoice',
            data: invoicePayload,
          },
        }).catch(() => {})
        whatsappMessage = `Payment recorded & full invoice email queued to ${recipientEmail}.`
      }

      setPaymentTarget(null)
      setReceipt({
        ...receiptFromPayment(savedPayment),
        whatsappMessage,
        whatsappError: false,
      })
      refreshAll()
    } catch (error) {
      setActionError(errorText(error, 'The payment could not be recorded.'))
    } finally {
      setSaving(false)
    }
  }

  const monthTotal = dailyCollections.reduce(
    (total, collection) => total + Number(collection.total_amount),
    0,
  )
  const displayCashMonth = Number(methodTotals.cash_month) || cashTotalLoaded
  const displayUpiMonth = Number(methodTotals.upi_month) || upiTotalLoaded
  const hasRazorpay = Boolean(upiSettings?.razorpay_enabled && upiSettings?.razorpay_key_id)

  return (
    <div className="dashboard-content payment-page">
      <section className="welcome-row payment-welcome" aria-labelledby="payments-heading">
        <div>
          <p className="panel-kicker">Fees and collections</p>
          <h1 id="payments-heading">Payments</h1>
          <p className="welcome-subtitle">
            Cash is recorded manually; GPay / UPI uses your live scanner & automatic Razorpay webhook tracking.
          </p>
        </div>
        <div className="payment-cash-header-actions">
          <button
            className="secondary-button"
            disabled={!supabase || summaryState === 'loading'}
            onClick={refreshAll}
            type="button"
          >
            <RefreshCw size={14} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>Payments need a Supabase connection.</strong>
          <span>Connect the project and apply the plans and payments migration.</span>
        </div>
      )}
      {summaryError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Payment totals could not be loaded.</strong>
          <span>{summaryError}</span>
        </div>
      )}

      <section className="payment-summary payment-summary-4" aria-label="Payment summary">
        <article className="metric-card payment-summary-card">
          <div className="metric-heading">
            <span>Pending fees</span>
            <span className="metric-icon metric-icon-gold"><WalletCards size={16} aria-hidden="true" /></span>
          </div>
          <p className="metric-value">
            {summaryState === 'ready' ? formatCurrency(summary.pending_fees) : '—'}
          </p>
          <p className="metric-footnote">Remaining on current memberships</p>
        </article>

        <article className="metric-card payment-summary-card">
          <div className="metric-heading">
            <span>Cash (Month)</span>
            <span className="metric-icon"><Banknote size={16} aria-hidden="true" /></span>
          </div>
          <p className="metric-value">
            {summaryState === 'ready' ? formatCurrency(displayCashMonth) : '—'}
          </p>
          <p className="metric-footnote">
            Today: {formatCurrency(methodTotals.cash_today)} · Manual entries
          </p>
        </article>

        <article className="metric-card payment-summary-card">
          <div className="metric-heading">
            <span>GPay / UPI (Month)</span>
            <span className="metric-icon metric-icon-green"><QrCode size={16} aria-hidden="true" /></span>
          </div>
          <p className="metric-value">
            {summaryState === 'ready' ? formatCurrency(displayUpiMonth) : '—'}
          </p>
          <p className="metric-footnote">
            Today: {formatCurrency(methodTotals.upi_today)} · {hasRazorpay ? 'Auto webhook ON' : 'Scanner / UTR'}
          </p>
        </article>

        <article className="metric-card payment-summary-card">
          <div className="metric-heading">
            <span>Total this month</span>
            <span className="metric-icon"><CalendarDays size={16} aria-hidden="true" /></span>
          </div>
          <p className="metric-value">
            {summaryState === 'ready' ? formatCurrency(summary.monthly_revenue) : '—'}
          </p>
          <p className="metric-footnote">Today total: {formatCurrency(summary.collected_today)}</p>
        </article>
      </section>

      <section className="panel payment-balances-panel" aria-label="Member fee balances">
        <div className="payment-toolbar">
          <div>
            <p className="panel-kicker">Member balances</p>
            <h2>Collect Cash or show GPay / UPI Scanner</h2>
          </div>
          <label className="member-search payment-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search members with fee balances"
              disabled={!supabase}
              maxLength={100}
              onChange={(event) => {
                setSearch(event.target.value)
                setBalancePage(0)
                setBalances([])
                setBalanceState('loading')
                setBalanceError('')
              }}
              placeholder="Search name or roll number (e.g. 100)"
              type="search"
              value={search}
            />
          </label>
        </div>

        {balanceError && (
          <div className="data-notice data-notice-error payment-inline-error" role="alert">
            <strong>Member balances could not be loaded.</strong>
            <span>{balanceError}</span>
          </div>
        )}
        <div className="members-table-wrap">
          <table className="members-table payment-balance-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Membership</th>
                <th scope="col">Fee</th>
                <th scope="col">Paid</th>
                <th scope="col">Balance</th>
                <th scope="col">Collect Payment</th>
              </tr>
            </thead>
            <tbody>
              {balances.map((member) => {
                const balance = Number(member.balance_due)
                return (
                  <tr key={member.member_id}>
                    <td>
                      <strong className="payment-member-name">{member.full_name}</strong>
                      <small className="payment-member-roll">{member.roll_number} · {member.phone_number}</small>
                    </td>
                    <td className="table-plan">
                      <strong>{member.membership_plan}</strong>
                      <small>{formatDate(member.membership_start_date)} – {formatDate(member.membership_end_date)}</small>
                    </td>
                    <td>{formatCurrency(member.membership_fees)}</td>
                    <td>{formatCurrency(member.total_paid)}</td>
                    <td>
                      <span className={balance > 0 ? 'payment-balance-due' : 'payment-balance-settled'}>
                        {formatCurrency(balance)}
                      </span>
                    </td>
                    <td>
                      {balance > 0 ? (
                        <div className="payment-row-actions">
                          <button
                            className="secondary-button payment-record-button"
                            disabled={balanceState !== 'ready'}
                            onClick={() => openCashPayment(member)}
                            type="button"
                          >
                            <Banknote size={13} aria-hidden="true" />
                            Cash
                          </button>
                          <button
                            className="payment-upi-button"
                            disabled={balanceState !== 'ready'}
                            onClick={() => openGpayScanner(member)}
                            type="button"
                          >
                            <QrCode size={13} aria-hidden="true" />
                            GPay QR
                          </button>
                        </div>
                      ) : (
                        <span className="payment-balance-settled">Settled</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {balanceState === 'loading' && <p className="table-message">Loading member balances…</p>}
        {balanceState === 'ready' && balances.length === 0 && (
          <p className="table-message">
            {search ? `No members match “${search}”.` : 'No members yet. Add a member to track fees.'}
          </p>
        )}
        {balanceState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load balances.</p>
        )}
        {balanceHasMore && balanceState === 'ready' && (
          <div className="members-load-more">
            <button
              className="secondary-button"
              onClick={() => {
                setBalanceState('loading')
                setBalancePage((current) => current + 1)
              }}
              type="button"
            >
              Load more members
            </button>
          </div>
        )}
      </section>

      <section className="panel payment-history-panel" aria-label="Separate Cash and GPay payment history">
        <div className="payment-toolbar">
          <div>
            <p className="panel-kicker">Separated ledgers</p>
            <h2>Payment history</h2>
          </div>
          <div className="payment-method-tabs" role="tablist" aria-label="Filter payments by method">
            {[
              { id: 'all', label: `All (${payments.length})` },
              { id: 'cash', label: 'Cash (Manual)' },
              { id: 'upi', label: 'GPay / UPI (Auto)' },
              { id: 'other', label: 'Other' },
            ].map((tab) => (
              <button
                aria-selected={historyFilter === tab.id}
                className={`payment-method-tab${historyFilter === tab.id ? ' is-active' : ''}`}
                key={tab.id}
                onClick={() => setHistoryFilter(tab.id)}
                role="tab"
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        {paymentError && (
          <div className="data-notice data-notice-error payment-inline-error" role="alert">
            <strong>Payment history could not be loaded.</strong>
            <span>{paymentError}</span>
          </div>
        )}
        <div className="members-table-wrap">
          <table className="members-table payment-history-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Member</th>
                <th scope="col">Receipt</th>
                <th scope="col">Method & Source</th>
                <th scope="col">Amount</th>
                <th scope="col">View</th>
              </tr>
            </thead>
            <tbody>
              {filteredPayments.map((payment) => (
                <tr key={payment.id}>
                  <td>{formatDate(payment.payment_date)}</td>
                  <td>
                    <strong className="payment-member-name">{payment.member_name}</strong>
                    <small className="payment-member-roll">{payment.roll_number} · {payment.membership_plan}</small>
                  </td>
                  <td>{payment.receipt_number}</td>
                  <td>
                    <span className={`payment-method-badge ${payment.method === 'upi' ? 'is-upi' : payment.method === 'cash' ? 'is-cash' : ''}`}>
                      {payment.method === 'upi' ? 'GPay / UPI' : PAYMENT_METHODS.find((item) => item.value === payment.method)?.label ?? payment.method}
                    </span>
                    <small className="payment-source-note">
                      {paymentSourceLabel(payment)}
                      {payment.transaction_id ? ` · ${payment.transaction_id}` : ''}
                    </small>
                  </td>
                  <td className="table-fee">{formatCurrency(payment.amount)}</td>
                  <td>
                    <button
                      aria-label={`View receipt ${payment.receipt_number}`}
                      className="attendance-history-button"
                      onClick={() => setReceipt(receiptFromPayment(payment))}
                      type="button"
                    >
                      <Receipt size={13} aria-hidden="true" />
                      Receipt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {paymentState === 'loading' && <p className="table-message">Loading payment history…</p>}
        {paymentState === 'ready' && filteredPayments.length === 0 && (
          <p className="table-message">
            {historyFilter === 'cash'
              ? 'No Cash payments recorded yet.'
              : historyFilter === 'upi'
                ? 'No GPay / UPI payments recorded yet.'
                : 'No payments have been recorded yet.'}
          </p>
        )}
        {paymentState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load history.</p>
        )}
        {paymentHasMore && paymentState === 'ready' && (
          <div className="members-load-more">
            <button
              className="secondary-button"
              onClick={() => {
                setPaymentState('loading')
                setPaymentPage((current) => current + 1)
              }}
              type="button"
            >
              Load older payments
            </button>
          </div>
        )}
      </section>

      <section className="panel payment-report-panel" aria-label="Monthly collections report">
        <div className="payment-toolbar">
          <div>
            <p className="panel-kicker">Daily collection</p>
            <h2>Monthly revenue</h2>
          </div>
          <label className="attendance-date-field attendance-month-field">
            <span>Report month</span>
            <input
              aria-label="Payment report month"
              disabled={!supabase}
              onChange={(event) => {
                if (event.target.value) {
                  setSelectedMonth(event.target.value)
                  setReportState('loading')
                  setDailyCollections([])
                  setReportError('')
                }
              }}
              type="month"
              value={selectedMonth}
            />
          </label>
        </div>
        <div className="payment-report-total">
          <span>Collected in {new Intl.DateTimeFormat('en-IN', {
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          }).format(new Date(`${selectedMonth}-01T00:00:00Z`))}</span>
          <strong>{reportState === 'ready' ? formatCurrency(monthTotal) : '—'}</strong>
        </div>
        {reportError && (
          <div className="data-notice data-notice-error payment-inline-error" role="alert">
            <strong>The monthly collection report could not be loaded.</strong>
            <span>{reportError}</span>
          </div>
        )}
        <div className="members-table-wrap">
          <table className="members-table payment-report-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Payments</th>
                <th scope="col">Collection</th>
              </tr>
            </thead>
            <tbody>
              {dailyCollections.map((collection) => (
                <tr key={collection.payment_date}>
                  <td>{formatDate(collection.payment_date)}</td>
                  <td>{collection.payment_count}</td>
                  <td className="table-fee">{formatCurrency(collection.total_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {reportState === 'loading' && <p className="table-message">Loading monthly collections…</p>}
        {reportState === 'ready' && dailyCollections.length === 0 && (
          <p className="table-message">No payments were recorded for this month.</p>
        )}
        {reportState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load this report.</p>
        )}
      </section>

      {paymentTarget && (
        <div className="modal-backdrop">
          <section
            aria-labelledby="payment-dialog-heading"
            aria-modal="true"
            className="member-dialog payment-dialog"
            role="dialog"
          >
            <div className="dialog-heading">
              <div>
                <p className="panel-kicker">Manual Cash / Offline Record</p>
                <h2 id="payment-dialog-heading">Record payment</h2>
                <p className="payment-dialog-member">
                  {paymentTarget.full_name} · #{paymentTarget.roll_number}
                </p>
              </div>
              <button
                aria-label="Close payment form"
                className="icon-button"
                disabled={saving}
                onClick={() => setPaymentTarget(null)}
                type="button"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="payment-dialog-balance">
              Outstanding balance <strong>{formatCurrency(paymentTarget.balance_due)}</strong>
            </p>
            <form className="member-form" onSubmit={recordPayment}>
              <label className="form-field">
                <span>Amount (₹)</span>
                <input
                  aria-label="Payment amount in Indian rupees"
                  autoFocus
                  min="0.01"
                  onChange={(event) => setPaymentAmount(event.target.value)}
                  required
                  step="0.01"
                  type="number"
                  value={paymentAmount}
                />
              </label>
              <label className="form-field">
                <span>Payment date</span>
                <input
                  onChange={(event) => setPaymentDate(event.target.value)}
                  required
                  type="date"
                  value={paymentDate}
                />
              </label>
              <label className="form-field">
                <span>Method</span>
                <select onChange={(event) => setPaymentMethod(event.target.value)} value={paymentMethod}>
                  {PAYMENT_METHODS.filter((method) => method.value !== 'upi').map((method) => (
                    <option key={method.value} value={method.value}>{method.label}</option>
                  ))}
                  <option value="upi">UPI (Manual override)</option>
                </select>
              </label>
              <label className="form-field">
                <span>Note <small>Optional</small></span>
                <input
                  maxLength={280}
                  onChange={(event) => setPaymentNotes(event.target.value)}
                  placeholder="Received at reception desk"
                  type="text"
                  value={paymentNotes}
                />
              </label>
              {actionError && (
                <div className="data-notice data-notice-error payment-inline-error form-field-wide" role="alert">
                  <strong>Payment was not recorded.</strong>
                  <span>{actionError}</span>
                </div>
              )}
              <div className="dialog-actions form-field-wide">
                <button
                  className="secondary-button"
                  disabled={saving}
                  onClick={() => setPaymentTarget(null)}
                  type="button"
                >
                  Cancel
                </button>
                <button className="primary-button" disabled={saving} type="submit">
                  <CreditCard size={14} aria-hidden="true" />
                  {saving ? 'Recording…' : 'Record Cash payment'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {scannerTarget && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setScannerTarget(null)
            }
          }}
        >
          <section
            aria-labelledby="scanner-dialog-heading"
            aria-modal="true"
            className="member-dialog payment-scanner-dialog"
            role="dialog"
          >
            <div className="dialog-heading">
              <div>
                <p className="panel-kicker">GPay / UPI Scanner</p>
                <h2 id="scanner-dialog-heading">{scannerTarget.full_name}</h2>
                <p className="payment-dialog-member">
                  Roll #{scannerTarget.roll_number} · {scannerTarget.membership_plan}
                </p>
              </div>
              <button
                aria-label="Close GPay scanner"
                className="icon-button"
                onClick={() => setScannerTarget(null)}
                type="button"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <UpiQrCard
              amount={scannerTarget.balance_due}
              heading={`Scan to pay ${formatCurrency(scannerTarget.balance_due)}`}
              note={`Gym Roll ${scannerTarget.roll_number}`}
              payeeName={upiSettings?.upi_payee_name}
              subtitle="Direct scanner using your configured UPI ID & custom payee name."
              upiId={upiSettings?.upi_id}
            />

            <div className="payment-scanner-actions">
              {hasRazorpay && (
                <button
                  className="primary-button"
                  disabled={scannerBusy}
                  onClick={() => startRazorpayForMember(scannerTarget)}
                  type="button"
                >
                  <Zap size={14} aria-hidden="true" />
                  {scannerBusy ? 'Opening Razorpay…' : `Auto-record via Razorpay GPay (${formatCurrency(scannerTarget.balance_due)})`}
                </button>
              )}
              {scannerError && (
                <div className="data-notice data-notice-error" role="alert"><strong>{scannerError}</strong></div>
              )}
              {scannerMessage && (
                <div className="data-notice settings-success" role="status"><strong>{scannerMessage}</strong></div>
              )}
              <p className="payment-scanner-note">
                {hasRazorpay
                  ? 'Payments completed through Razorpay automatically record under GPay / UPI via webhook.'
                  : 'For 100% automatic recording after GPay scan, enable Razorpay webhook automation in Settings.'}
              </p>
              <div className="dialog-actions">
                <button
                  className="secondary-button"
                  onClick={() => {
                    const target = scannerTarget
                    setScannerTarget(null)
                    openCashPayment(target)
                    setPaymentMethod('upi')
                  }}
                  type="button"
                >
                  Record UPI manually
                </button>
                <button className="secondary-button" onClick={() => setScannerTarget(null)} type="button">
                  Close
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {receipt && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setReceipt(null)
            }
          }}
        >
          <section
            aria-labelledby="payment-receipt-heading"
            aria-modal="true"
            className="member-dialog payment-receipt-dialog"
            role="dialog"
          >
            <div className="dialog-heading">
              <div>
                <p className="panel-kicker">Payment receipt</p>
                <h2 id="payment-receipt-heading">{receipt.receipt_number}</h2>
              </div>
              <button
                aria-label="Close receipt"
                className="icon-button"
                onClick={() => setReceipt(null)}
                type="button"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="receipt-lines">
              <div><span>Member</span><strong>{receipt.member_name}</strong></div>
              <div><span>Roll number</span><strong>{receipt.roll_number}</strong></div>
              <div><span>Plan</span><strong>{receipt.membership_plan}</strong></div>
              <div><span>Payment date</span><strong>{formatDate(receipt.payment_date)}</strong></div>
              <div>
                <span>Method</span>
                <strong>{PAYMENT_METHODS.find((item) => item.value === receipt.method)?.label ?? receipt.method}</strong>
              </div>
              <div className="receipt-total"><span>Amount received</span><strong>{formatCurrency(receipt.amount)}</strong></div>
              {receipt.balance_due !== undefined && (
                <div><span>Balance remaining</span><strong>{formatCurrency(receipt.balance_due)}</strong></div>
              )}
              {receipt.notes && <div><span>Note</span><strong>{receipt.notes}</strong></div>}
            </div>
            {receipt.whatsappMessage && (
              <div
                className={`data-notice${receipt.whatsappError ? ' data-notice-error' : ''}`}
                role={receipt.whatsappError ? 'alert' : 'status'}
              >
                <strong>{receipt.whatsappMessage}</strong>
              </div>
            )}
            <div className="dialog-actions">
              {receipt.member_id && (
                <a
                  className="secondary-button"
                  href={`/invoice/${encodeURIComponent(receipt.member_id)}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  View invoice
                </a>
              )}
              <button className="secondary-button" onClick={() => setReceipt(null)} type="button">
                Close receipt
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
