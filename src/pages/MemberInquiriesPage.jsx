import { useEffect, useMemo, useState } from 'react'
import { Check, Clock3, Mail, MessageSquareText, Phone, RefreshCw, UserPlus, X } from 'lucide-react'
import { formatDate } from '../lib/membership'
import '../Modules.css'

const INQUIRY_COLUMNS =
  'id,lead_type,full_name,phone_number,email,age,gender,preferred_plan,preferred_start_date,emergency_contact,message,status,linked_member_id,reviewed_at,created_at'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'new', label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'approved', label: 'Approved' },
  { id: 'closed', label: 'Closed' },
]

function statusLabel(status) {
  return {
    new: 'New',
    contacted: 'Contacted',
    approved: 'Approved',
    declined: 'Declined',
    completed: 'Resolved',
  }[status] ?? status
}

function formatTimestamp(value) {
  if (!value) {
    return '—'
  }
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function getActionError(error) {
  return error instanceof Error ? error.message : 'The inquiry could not be updated.'
}

export default function MemberInquiriesPage({ onEnroll, supabase, userId }) {
  const [inquiries, setInquiries] = useState([])
  const [loadState, setLoadState] = useState(supabase ? 'loading' : 'unconfigured')
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [filter, setFilter] = useState('all')
  const [refreshKey, setRefreshKey] = useState(0)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    supabase
      .from('member_inquiries')
      .select(INQUIRY_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(500)
      .then(({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          setLoadError(error.message)
          setLoadState('error')
          return
        }
        setInquiries(data ?? [])
        setLoadError('')
        setLoadState('ready')
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(getActionError(error))
          setLoadState('error')
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase, refreshKey])

  const visibleInquiries = useMemo(() => inquiries.filter((inquiry) => {
    if (filter === 'closed') {
      return inquiry.status === 'declined' || inquiry.status === 'completed'
    }
    return filter === 'all' || inquiry.status === filter
  }), [filter, inquiries])

  async function updateStatus(inquiry, nextStatus) {
    if (!supabase || busyId) {
      return
    }
    if (
      nextStatus === 'declined' &&
      !window.confirm(`Decline ${inquiry.full_name}'s ${inquiry.lead_type} request?`)
    ) {
      return
    }

    setBusyId(inquiry.id)
    setActionError('')
    try {
      const { data, error } = await supabase
        .from('member_inquiries')
        .update({
          status: nextStatus,
          reviewed_by: userId,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', inquiry.id)
        .select('id')
        .maybeSingle()
      if (error) {
        throw new Error(error.message)
      }
      if (!data) {
        throw new Error('The inquiry was not updated. It may have already been reviewed.')
      }
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setActionError(getActionError(error))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="dashboard-content inquiries-page">
      <section className="welcome-row inquiries-welcome" aria-labelledby="inquiries-heading">
        <div>
          <p className="panel-kicker">Public website</p>
          <h1 id="inquiries-heading">Member inquiries</h1>
          <p className="welcome-subtitle">
            Review registration requests and contact notes before creating member records.
          </p>
        </div>
        <button
          className="secondary-button"
          disabled={!supabase || loadState === 'loading'}
          onClick={() => setRefreshKey((current) => current + 1)}
          type="button"
        >
          <RefreshCw size={14} aria-hidden="true" />
          Refresh
        </button>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>Inquiries need a Supabase connection.</strong>
          <span>Apply the public website migration and connect the project to review submissions.</span>
        </div>
      )}
      {loadError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Member inquiries could not be loaded.</strong>
          <span>{loadError}</span>
        </div>
      )}
      {actionError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>The inquiry action did not complete.</strong>
          <span>{actionError}</span>
        </div>
      )}

      <section className="panel inquiries-panel" aria-label="Public member inquiries">
        <div className="inquiries-toolbar">
          <div className="inquiries-count">
            <span className="inquiries-count-icon"><MessageSquareText size={17} aria-hidden="true" /></span>
            <span>
              <strong>{loadState === 'ready' ? visibleInquiries.length : '—'}</strong>
              <small>{visibleInquiries.length === 1 ? 'request shown' : 'requests shown'}</small>
            </span>
          </div>
          <div className="inquiry-filters" aria-label="Filter inquiries">
            {FILTERS.map((option) => (
              <button
                aria-pressed={filter === option.id}
                className={filter === option.id ? 'is-active' : ''}
                key={option.id}
                onClick={() => setFilter(option.id)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="members-table-wrap">
          <table className="members-table inquiries-table">
            <thead>
              <tr>
                <th scope="col">Request</th>
                <th scope="col">Contact</th>
                <th scope="col">Plan / message</th>
                <th scope="col">Received</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleInquiries.map((inquiry) => {
                const open = inquiry.status === 'new' || inquiry.status === 'contacted'
                return (
                  <tr key={inquiry.id}>
                    <td>
                      <strong className="inquiry-name">{inquiry.full_name}</strong>
                      <small className="inquiry-type">
                        {inquiry.lead_type === 'registration' ? 'Registration request' : 'Contact inquiry'}
                      </small>
                    </td>
                    <td>
                      <span className="inquiry-contact-line"><Phone size={12} aria-hidden="true" />{inquiry.phone_number}</span>
                      <span className="inquiry-contact-line"><Mail size={12} aria-hidden="true" />{inquiry.email || 'No email provided'}</span>
                    </td>
                    <td className="inquiry-detail-cell">
                      {inquiry.preferred_plan && <strong>{inquiry.preferred_plan}</strong>}
                      {inquiry.preferred_start_date && <span>Preferred start: {formatDate(inquiry.preferred_start_date)}</span>}
                      {inquiry.emergency_contact && <span>Emergency: {inquiry.emergency_contact}</span>}
                      {inquiry.message && <span>{inquiry.message}</span>}
                      {inquiry.linked_member_id && <small>Member record created</small>}
                    </td>
                    <td>{formatTimestamp(inquiry.created_at)}</td>
                    <td>
                      <span className={`inquiry-status inquiry-status-${inquiry.status}`}>
                        {statusLabel(inquiry.status)}
                      </span>
                    </td>
                    <td>
                      {open ? (
                        <div className="inquiry-actions">
                          {inquiry.lead_type === 'registration' && (
                            <button
                              className="primary-button inquiry-action-button"
                              disabled={Boolean(busyId)}
                              onClick={() => onEnroll(inquiry)}
                              type="button"
                            >
                              <UserPlus size={13} aria-hidden="true" />
                              Approve & enroll
                            </button>
                          )}
                          {inquiry.status === 'new' && (
                            <button
                              className="secondary-button inquiry-action-button"
                              disabled={Boolean(busyId)}
                              onClick={() => updateStatus(inquiry, 'contacted')}
                              type="button"
                            >
                              <Clock3 size={13} aria-hidden="true" />
                              Contacted
                            </button>
                          )}
                          {inquiry.lead_type === 'contact' && (
                            <button
                              className="secondary-button inquiry-action-button"
                              disabled={Boolean(busyId)}
                              onClick={() => updateStatus(inquiry, 'completed')}
                              type="button"
                            >
                              <Check size={13} aria-hidden="true" />
                              Resolve
                            </button>
                          )}
                          <button
                            className="icon-button delete-action"
                            aria-label={`Decline ${inquiry.full_name}'s request`}
                            disabled={Boolean(busyId)}
                            onClick={() => updateStatus(inquiry, 'declined')}
                            type="button"
                          >
                            <X size={14} aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <span className="inquiry-reviewed-date">
                          {inquiry.reviewed_at ? `Reviewed ${formatDate(inquiry.reviewed_at.slice(0, 10))}` : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {loadState === 'loading' && <p className="table-message">Loading inquiry records…</p>}
        {loadState === 'ready' && visibleInquiries.length === 0 && (
          <p className="table-message">
            {filter === 'all' ? 'No public inquiries have been received yet.' : `No ${filter} inquiries.`}
          </p>
        )}
        {loadState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to review submissions.</p>
        )}
      </section>
      <p className="inquiries-footnote">
        Public submissions are stored as inquiries only. A member record is created only after an administrator enrolls an approved registration.
      </p>
    </div>
  )
}
