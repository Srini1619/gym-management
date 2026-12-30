import { useEffect, useState } from 'react'
import { CalendarDays, CreditCard, Receipt, Search, WalletCards, X } from 'lucide-react'
import { formatCurrency, formatDate, localDateISO } from '../lib/membership'
import { PAYMENT_METHODS, paymentAmountError } from '../lib/payments'
import { normalizeWhatsAppApiPhone } from '../lib/selfRegistration'
import {
  buildGymInvoiceParams,
  isWhatsAppSendSuccessful,
  whatsappFunctionErrorMessage,
} from '../lib/whatsapp'
import '../Modules.css'

const PAGE_SIZE = 50
const PAYMENT_COLUMNS =
  'id,receipt_number,member_id,member_name,roll_number,membership_plan,membership_start_date,membership_end_date,amount,payment_date,method,notes,created_at'

const emptySummary = {
  pending_fees: 0,
  collected_today: 0,
  monthly_revenue: 0,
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

export default function PaymentsPage({ supabase }) {
  const today = localDateISO()
  const [summary, setSummary] = useState(emptySummary)
  const [summaryState, setSummaryState] = useState(supabase ? 'loading' : 'unconfigured')
  const [summaryError, setSummaryError] = useState('')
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
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7))
  const [dailyCollections, setDailyCollections] = useState([])
  const [reportState, setReportState] = useState(supabase ? 'loading' : 'unconfigured')
  const [reportError, setReportError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [paymentTarget, setPaymentTarget] = useState(null)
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

    async function loadSummary() {
      setSummaryState('loading')
      setSummaryError('')

      try {
        const { data, error } = await supabase.rpc('get_payment_summary', {
          p_as_of: today,
        })
        if (error) {
          throw new Error(error.message)
        }
        if (!data?.[0]) {
          throw new Error('The payment summary returned no data.')
        }
        if (!cancelled) {
          setSummary(data[0])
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
        const { data, error } = await supabase
          .from('payments')
          .select(PAYMENT_COLUMNS)
          .order('payment_date', { ascending: false })
          .order('created_at', { ascending: false })
          .range(paymentPage * PAGE_SIZE, (paymentPage + 1) * PAGE_SIZE - 1)
        if (error) {
          throw new Error(error.message)
        }

        if (!cancelled) {
          const pageRows = data ?? []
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

  function openPayment(member) {
    setPaymentTarget(member)
    setPaymentAmount(Number(member.balance_due).toFixed(2))
    setPaymentDate(today)
    setPaymentMethod('cash')
    setPaymentNotes('')
    setActionError('')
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

      let whatsappMessage = ''
      let whatsappError = false
      try {
        const phone = normalizeWhatsAppApiPhone(paymentTarget.phone_number)
        if (!/^\d{8,15}$/.test(phone)) {
          throw new Error('The member phone number must include a valid country code.')
        }
        const { data: invoice, error: invoiceError } = await supabase.rpc(
          'get_public_invoice',
          { p_member_id: savedPayment.member_id },
        )
        if (invoiceError) {
          throw new Error(invoiceError.message)
        }
        if (!invoice?.member) {
          throw new Error('Invoice details could not be loaded for this member.')
        }
        const { data: messageResult, error: messageError } = await supabase.functions.invoke(
          'send-whatsapp',
          {
            body: {
              phone,
              templateName: 'gym_invoice',
              languageCode: 'en',
              params: buildGymInvoiceParams(invoice, window.location.origin),
            },
          },
        )
        if (messageError) {
          throw new Error(await whatsappFunctionErrorMessage(messageError))
        }
        if (isWhatsAppSendSuccessful(messageResult)) {
          whatsappMessage = 'Invoice sent to the member on WhatsApp.'
        } else if (messageResult?.status === 'pending') {
          whatsappMessage = messageResult.message || 'The invoice WhatsApp message remains pending.'
        } else {
          throw new Error(
            messageResult?.message || 'The WhatsApp function did not confirm the invoice message.',
          )
        }
      } catch (notificationError) {
        whatsappError = true
        whatsappMessage = `Payment recorded, but the invoice WhatsApp message could not be sent: ${errorText(
          notificationError,
          'Unknown notification error.',
        )}`
      }

      setPaymentTarget(null)
      setReceipt({
        ...receiptFromPayment(savedPayment),
        whatsappMessage,
        whatsappError,
      })
      setBalancePage(0)
      setPaymentPage(0)
      setBalanceState('loading')
      setPaymentState('loading')
      setSummaryState('loading')
      setReportState('loading')
      setRefreshKey((current) => current + 1)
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

  return (
    <div className="dashboard-content payment-page">
      <section className="welcome-row payment-welcome" aria-labelledby="payments-heading">
        <div>
          <p className="panel-kicker">Fees and collections</p>
          <h1 id="payments-heading">Payments</h1>
          <p className="welcome-subtitle">Record dues, review collections, and open receipts.</p>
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

      <section className="payment-summary" aria-label="Payment summary">
        {[
          { label: 'Pending fees', value: summary.pending_fees, icon: WalletCards, tone: 'gold' },
          { label: 'Collected today', value: summary.collected_today, icon: CalendarDays, tone: 'green' },
          { label: 'Month to date', value: summary.monthly_revenue, icon: CreditCard, tone: '' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <article className="metric-card payment-summary-card" key={label}>
            <div className="metric-heading">
              <span>{label}</span>
              <span className={`metric-icon${tone ? ` metric-icon-${tone}` : ''}`}>
                <Icon size={16} aria-hidden="true" />
              </span>
            </div>
            <p className="metric-value">
              {summaryState === 'ready' ? formatCurrency(value) : '—'}
            </p>
            <p className="metric-footnote">
              {label === 'Pending fees' ? 'Remaining on current memberships' : 'Recorded payment transactions'}
            </p>
          </article>
        ))}
      </section>

      <section className="panel payment-balances-panel" aria-label="Member fee balances">
        <div className="payment-toolbar">
          <div>
            <p className="panel-kicker">Member balances</p>
            <h2>Outstanding fees</h2>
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
                <th scope="col">Action</th>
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
                      <button
                        className="secondary-button payment-record-button"
                        disabled={balanceState !== 'ready' || balance <= 0}
                        onClick={() => openPayment(member)}
                        type="button"
                      >
                        <CreditCard size={13} aria-hidden="true" />
                        {balance > 0 ? 'Record payment' : 'Settled'}
                      </button>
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

      <section className="panel payment-history-panel" aria-label="Payment history">
        <div className="payment-toolbar">
          <div>
            <p className="panel-kicker">Recorded transactions</p>
            <h2>Payment history</h2>
          </div>
          <span className="sample-tag live-tag">{paymentState === 'ready' ? 'Live' : 'Database'}</span>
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
                <th scope="col">Method</th>
                <th scope="col">Amount</th>
                <th scope="col">View</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td>{formatDate(payment.payment_date)}</td>
                  <td>
                    <strong className="payment-member-name">{payment.member_name}</strong>
                    <small className="payment-member-roll">{payment.roll_number} · {payment.membership_plan}</small>
                  </td>
                  <td>{payment.receipt_number}</td>
                  <td>{PAYMENT_METHODS.find((item) => item.value === payment.method)?.label ?? payment.method}</td>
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
        {paymentState === 'ready' && payments.length === 0 && (
          <p className="table-message">No payments have been recorded yet.</p>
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
                <p className="panel-kicker">Record a transaction</p>
                <h2 id="payment-dialog-heading">Member payment</h2>
                <p className="payment-dialog-member">
                  {paymentTarget.full_name} · {paymentTarget.roll_number}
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
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method.value} value={method.value}>{method.label}</option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Note <small>Optional</small></span>
                <input
                  maxLength={280}
                  onChange={(event) => setPaymentNotes(event.target.value)}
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
                  {saving ? 'Recording…' : 'Record payment'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {receipt && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setReceipt(null)
          }
        }}>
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
