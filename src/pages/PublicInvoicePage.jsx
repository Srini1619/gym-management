import { useEffect, useState } from 'react'
import { ArrowLeft, Download, FileText } from 'lucide-react'
import { useGymBrand } from '../components/useGymBrand'
import {
  formatInvoiceCurrency,
  formatInvoiceDate,
  getInvoiceDurationDays,
} from '../lib/whatsapp'
import './PublicInvoice.css'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function currentDateInIndia() {
  const parts = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
  }).formatToParts(new Date())
  const part = (type) => parts.find((item) => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export default function PublicInvoicePage({ invoiceId, supabase }) {
  const { brand } = useGymBrand()
  const [invoiceResult, setInvoiceResult] = useState({
    invoice: null,
    invoiceId: null,
    state: 'loading',
  })

  useEffect(() => {
    if (!supabase || !UUID_PATTERN.test(invoiceId ?? '')) {
      return undefined
    }

    let cancelled = false
    supabase
      .rpc('get_public_invoice', { p_member_id: invoiceId })
      .then(({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          throw new Error(error.message)
        }
        if (!data?.member) {
          setInvoiceResult({ invoice: null, invoiceId, state: 'not-found' })
          return
        }
        setInvoiceResult({ invoice: data, invoiceId, state: 'ready' })
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('Public invoice could not be loaded:', error)
          setInvoiceResult({ invoice: null, invoiceId, state: 'error' })
        }
      })

    return () => {
      cancelled = true
    }
  }, [invoiceId, supabase])

  const state = !supabase
    ? 'unconfigured'
    : !UUID_PATTERN.test(invoiceId ?? '')
      ? 'not-found'
      : invoiceResult.invoiceId === invoiceId
        ? invoiceResult.state
        : 'loading'

  if (state !== 'ready') {
    const messages = {
      loading: ['Loading invoice', 'Retrieving the invoice details.'],
      unconfigured: ['Invoice unavailable', 'The gym database is not connected.'],
      'not-found': ['Invoice not found', 'Check the link or contact the gym team.'],
      error: ['Invoice unavailable', 'The invoice could not be loaded. Try again later or contact the gym team.'],
    }
    const [title, message] = messages[state] ?? messages.error
    return (
      <main className="public-invoice-page">
        <section className="invoice-state-card" role={state === 'error' ? 'alert' : 'status'}>
          <FileText size={24} aria-hidden="true" />
          <h1>{title}</h1>
          <p>{message}</p>
          <a href="/"><ArrowLeft size={15} aria-hidden="true" /> Return to gym website</a>
        </section>
      </main>
    )
  }

  const invoice = invoiceResult.invoice
  const { member, plan, payments = [] } = invoice
  const durationDays = getInvoiceDurationDays(
    member.membership_start_date,
    member.membership_end_date,
  )
  const pendingDue = Number(invoice.pending_due)
  const transactionRows = [
    ...(pendingDue > 0
      ? [{
          id: 'pending-due',
          payment_date: null,
          type: invoice.current_period_type || 'ADMISSION',
          membership_plan: plan?.name || member.membership_plan,
          amount: pendingDue,
          status: 'pending',
        }]
      : []),
    ...payments,
  ]

  return (
    <main className="public-invoice-page">
      <div className="invoice-action-bar">
        <a href="/"><ArrowLeft size={15} aria-hidden="true" /> Gym website</a>
        <button onClick={() => window.print()} type="button">
          <Download size={15} aria-hidden="true" />
          Download PDF
        </button>
      </div>

      <article className="invoice-sheet">
        <header className="invoice-header">
          <div className="invoice-gym">
            <strong>{brand.name.toUpperCase()}</strong>
            <span>{brand.address || 'Gym address to be added'}</span>
            {(brand.phone || brand.email) && (
              <span style={{ display: 'block', marginTop: 2 }}>
                {[brand.phone, brand.email].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
          <div className="invoice-wordmark">INVOICE</div>
        </header>

        <section className="invoice-summary" aria-label="Invoice summary">
          <div>
            <span>Bill to</span>
            <strong>{member.full_name}</strong>
          </div>
          <div>
            <span>Member ID</span>
            <strong>#{member.roll_number}</strong>
          </div>
          <div>
            <span>Date</span>
            <strong>{formatInvoiceDate(currentDateInIndia())}</strong>
          </div>
        </section>

        <section className="invoice-plan" aria-labelledby="invoice-plan-heading">
          <div className="invoice-section-heading">
            <span id="invoice-plan-heading">Membership plan</span>
            <strong>{plan?.name || member.membership_plan}</strong>
          </div>
          <div className="invoice-plan-details">
            <div><span>Duration</span><strong>{durationDays} days</strong></div>
            <div><span>Start date</span><strong>{formatInvoiceDate(member.membership_start_date)}</strong></div>
            <div><span>End date</span><strong>{formatInvoiceDate(member.membership_end_date)}</strong></div>
          </div>
        </section>

        <section className="invoice-payment-summary" aria-label="Payment breakdown">
          <div>
            <span>Amount paid</span>
            <strong>{formatInvoiceCurrency(invoice.amount_paid)}</strong>
          </div>
          <div>
            <span>Plan amount</span>
            <strong>{formatInvoiceCurrency(invoice.plan_amount)}</strong>
          </div>
        </section>

        <section className="invoice-due" aria-label="Pending due">
          <span>Total pending due</span>
          <strong>{formatInvoiceCurrency(pendingDue)}</strong>
        </section>

        <section className="invoice-transactions" aria-labelledby="invoice-transactions-heading">
          <div className="invoice-section-heading">
            <h2 id="invoice-transactions-heading">Recent transactions</h2>
            <span>{payments.length} recorded</span>
          </div>
          <div className="invoice-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Type</th>
                  <th scope="col">Package</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {transactionRows.map((payment) => (
                  <tr key={payment.id || payment.receipt_number}>
                    <td>{payment.payment_date ? formatInvoiceDate(payment.payment_date) : '—'}</td>
                    <td><span className={`invoice-type invoice-type-${payment.type?.toLowerCase()}`}>{payment.type}</span></td>
                    <td>{payment.membership_plan}</td>
                    <td>{formatInvoiceCurrency(payment.amount)}</td>
                    <td><span className={`invoice-status invoice-status-${payment.status}`}>{payment.status === 'paid' ? 'Paid' : 'Pending'}</span></td>
                  </tr>
                ))}
                {transactionRows.length === 0 && (
                  <tr><td className="invoice-empty" colSpan="5">No payment transactions recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="invoice-terms" aria-labelledby="invoice-terms-heading">
          <h2 id="invoice-terms-heading">Terms &amp; conditions</h2>
          <ul>
            <li>This invoice reflects the membership and payment records held by the gym.</li>
            <li>Membership validity follows the start and end dates shown above.</li>
            <li>Please contact reception if any invoice detail needs correction.</li>
            <li>Keep this invoice and recorded payment details for your records.</li>
          </ul>
        </section>

        <footer className="invoice-footer">
          <span>{brand.name.toUpperCase()}</span>
          <span>Thank you for training with us.</span>
        </footer>
      </article>
    </main>
  )
}
