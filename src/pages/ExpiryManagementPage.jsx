import { useEffect, useMemo, useState } from 'react'
import { Clock3, Copy, Lock, LockOpen, RefreshCw, Search } from 'lucide-react'
import {
  formatDate,
  getMembershipStatus,
  localDateISO,
} from '../lib/membership'
import '../Modules.css'

const PAGE_SIZE = 100

const FILTERS = [
  { id: 'all', label: 'All members', countKey: 'total_members', tone: '' },
  { id: 'active', label: 'Active', countKey: 'active_members', tone: 'green' },
  { id: 'expiring-soon', label: 'Expiring soon', countKey: 'expiring_soon', tone: 'yellow' },
  { id: 'expired', label: 'Expired', countKey: 'expired_members', tone: 'red' },
  { id: 'upcoming', label: 'Upcoming', countKey: 'upcoming_members', tone: 'slate' },
]

const emptySummary = {
  total_members: 0,
  active_members: 0,
  expiring_soon: 0,
  expired_members: 0,
  upcoming_members: 0,
}

function statusLabel(status) {
  return {
    active: 'Active',
    'expiring-soon': 'Expiring soon',
    expired: 'Expired',
    upcoming: 'Upcoming',
  }[status]
}

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

export default function ExpiryManagementPage({ supabase, onRenew }) {
  const today = localDateISO()
  const [summary, setSummary] = useState(emptySummary)
  const [members, setMembers] = useState([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loadState, setLoadState] = useState(supabase ? 'loading' : 'unconfigured')
  const [loadError, setLoadError] = useState('')
  const [copiedId, setCopiedId] = useState('')
  const [overrideBusyId, setOverrideBusyId] = useState('')
  const [overrideNotice, setOverrideNotice] = useState('')

  async function toggleExpiryOverride(member) {
    if (!supabase) return
    const nextAllowed = !member.expiry_override_allowed
    setOverrideBusyId(member.id)
    setOverrideNotice('')
    setLoadError('')
    try {
      const { error } = await supabase.rpc('set_member_expiry_override', {
        p_member_id: member.id,
        p_allowed: nextAllowed,
      })
      if (error) throw new Error(error.message)
      setMembers((current) =>
        current.map((item) =>
          item.id === member.id
            ? { ...item, expiry_override_allowed: nextAllowed }
            : item,
        ),
      )
      setOverrideNotice(
        nextAllowed
          ? `Temporary portal & attendance access unlocked for ${member.full_name} (#${member.roll_number}).`
          : `Portal & attendance re-locked for ${member.full_name} (#${member.roll_number}).`,
      )
    } catch (error) {
      setLoadError(errorText(error, 'Could not update expired access override.'))
    } finally {
      setOverrideBusyId('')
    }
  }

  async function copyRenewLink(member) {
    const url = `${window.location.origin}/renew/${encodeURIComponent(member.id)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(member.id)
      setTimeout(() => setCopiedId(''), 2000)
    } catch {
      window.prompt('Copy renewal link:', url)
    }
  }

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      setLoadState('loading')
      setLoadError('')

      try {
        const [membersResult, summaryResult] = await Promise.all([
          supabase.rpc('search_members', {
            p_search: search.trim(),
            p_limit: PAGE_SIZE,
            p_offset: page * PAGE_SIZE,
          }),
          supabase.rpc('get_member_metrics', { p_today: today }),
        ])
        const failedResult = [membersResult, summaryResult].find((result) => result.error)
        if (failedResult) {
          throw new Error(failedResult.error.message)
        }
        if (!summaryResult.data?.[0]) {
          throw new Error('The membership status summary returned no data.')
        }

        if (!cancelled) {
          const pageMembers = membersResult.data ?? []
          setMembers((current) => page === 0 ? pageMembers : [...current, ...pageMembers])
          setHasMore(pageMembers.length === PAGE_SIZE)
          setSummary(summaryResult.data[0])
          setLoadState('ready')
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorText(error, 'Membership expiry data could not be loaded.'))
          setLoadState('error')
        }
      }
    }, 140)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [supabase, search, page, today])

  const visibleMembers = useMemo(() => members
    .map((member) => ({ ...member, status: getMembershipStatus(member, today) }))
    .filter((member) => filter === 'all' || member.status === filter)
    .sort((left, right) => left.membership_end_date.localeCompare(right.membership_end_date)),
  [members, filter, today])

  return (
    <div className="dashboard-content expiry-page">
      <section className="welcome-row expiry-welcome" aria-labelledby="expiry-heading">
        <div>
          <p className="panel-kicker">Membership health</p>
          <h1 id="expiry-heading">Expiry management</h1>
          <p className="welcome-subtitle">
            Find memberships that need attention and renew them without losing remaining days.
          </p>
        </div>
        <span className="expiry-refresh-label">
          <Clock3 size={14} aria-hidden="true" />
          Updated for {formatDate(today)}
        </span>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>Expiry management needs a Supabase connection.</strong>
          <span>Connect the project to load member records.</span>
        </div>
      )}
      {loadError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Membership expiry data could not be loaded.</strong>
          <span>{loadError}</span>
        </div>
      )}
      {overrideNotice && (
        <div className="data-notice" role="status">
          <strong>{overrideNotice}</strong>
        </div>
      )}

      <section className="expiry-summary" aria-label="Membership status filters">
        {FILTERS.map(({ id, label, countKey, tone }) => (
          <button
            aria-pressed={filter === id}
            className={`expiry-filter-card${filter === id ? ' is-selected' : ''}${tone ? ` tone-${tone}` : ''}`}
            disabled={loadState === 'unconfigured'}
            key={id}
            onClick={() => setFilter(id)}
            type="button"
          >
            <span>{label}</span>
            <strong>{loadState === 'ready' ? Number(summary[countKey]).toLocaleString('en-IN') : '—'}</strong>
          </button>
        ))}
      </section>

      <section className="panel expiry-panel" aria-label="Membership expiry list">
        <div className="expiry-toolbar">
          <div>
            <p className="panel-kicker">Member directory</p>
            <h2>{FILTERS.find((item) => item.id === filter)?.label}</h2>
          </div>
          <label className="member-search expiry-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search members by name or roll number"
              disabled={!supabase}
              maxLength={100}
              onChange={(event) => {
                setSearch(event.target.value)
                setMembers([])
                setHasMore(false)
                setPage(0)
                setLoadState('loading')
              }}
              placeholder="Search name or roll number (e.g. 100)"
              type="search"
              value={search}
            />
          </label>
        </div>

        <div className="members-table-wrap">
          <table className="members-table expiry-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Plan</th>
                <th scope="col">Membership dates</th>
                <th scope="col">Status</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleMembers.map((member) => (
                <tr key={member.id}>
                  <td>
                    <strong className="expiry-member-name">{member.full_name}</strong>
                    <small className="expiry-roll-number">{member.roll_number}</small>
                  </td>
                  <td className="table-plan">
                    <strong>{member.membership_plan}</strong>
                  </td>
                  <td>
                    <span>{formatDate(member.membership_start_date)}</span>
                    <small className="expiry-end-date">Ends {formatDate(member.membership_end_date)}</small>
                  </td>
                  <td>
                    <span className={`membership-status status-${member.status}`}>
                      <span className="status-dot" />
                      {statusLabel(member.status)}
                    </span>
                    {member.status === 'expired' && (
                      <small
                        style={{
                          display: 'block',
                          marginTop: 4,
                          fontSize: 10,
                          fontWeight: 600,
                          color: member.expiry_override_allowed ? '#fcd34d' : '#fca5a5',
                        }}
                      >
                        {member.expiry_override_allowed ? 'Override ON' : 'Portal Locked'}
                      </small>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        className="secondary-button expiry-renew-button"
                        disabled={loadState !== 'ready'}
                        onClick={() => onRenew(member)}
                        type="button"
                      >
                        <RefreshCw size={13} aria-hidden="true" />
                        Renew
                      </button>
                      {member.status === 'expired' && (
                        <button
                          className="secondary-button expiry-renew-button"
                          disabled={loadState !== 'ready' || overrideBusyId === member.id}
                          onClick={() => toggleExpiryOverride(member)}
                          title={
                            member.expiry_override_allowed
                              ? 'Re-lock portal and attendance for this expired member'
                              : 'Temporarily allow portal and attendance even though expired'
                          }
                          type="button"
                        >
                          {member.expiry_override_allowed ? (
                            <Lock size={13} aria-hidden="true" />
                          ) : (
                            <LockOpen size={13} aria-hidden="true" />
                          )}
                          {overrideBusyId === member.id
                            ? 'Saving…'
                            : member.expiry_override_allowed
                              ? 'Lock'
                              : 'Allow'}
                        </button>
                      )}
                      <button
                        className="secondary-button expiry-renew-button"
                        disabled={loadState !== 'ready'}
                        onClick={() => copyRenewLink(member)}
                        title="Copy one-tap GPay/UPI renewal link for WhatsApp"
                        type="button"
                      >
                        <Copy size={13} aria-hidden="true" />
                        {copiedId === member.id ? 'Copied!' : 'WA Link'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {loadState === 'loading' && <p className="table-message">Loading membership statuses…</p>}
        {loadState === 'ready' && visibleMembers.length === 0 && (
          <p className="table-message">
            {search
              ? `No members match “${search}” in this status.`
              : 'No members are in this status.'}
          </p>
        )}
        {loadState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load statuses.</p>
        )}
        {hasMore && loadState === 'ready' && (
          <div className="members-load-more">
            <button
              className="secondary-button"
              onClick={() => {
                setLoadState('loading')
                setPage((current) => current + 1)
              }}
              type="button"
            >
              Load more members
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
