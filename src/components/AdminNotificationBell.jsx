import { useEffect, useState } from 'react'
import { Bell, CheckCircle2, CreditCard, RefreshCw, UserPlus, X } from 'lucide-react'
import { formatDate } from '../lib/membership'
import './AdminNotificationBell.css'

export default function AdminNotificationBell({ supabase, onNavigate }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [pendingCount, setPendingCount] = useState(0)
  const [loading, setLoading] = useState(false)

  async function loadAlerts() {
    if (!supabase) return
    setLoading(true)
    try {
      const [inqRes, upiRes, payRes] = await Promise.all([
        supabase
          .from('member_inquiries')
          .select('id,full_name,preferred_plan,status,created_at')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('upi_join_requests')
          .select('id,full_name,preferred_plan,amount,status,created_at')
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase
          .from('payments')
          .select('id,member_name,amount,method,payment_date,created_at')
          .order('created_at', { ascending: false })
          .limit(5),
      ])

      const feed = []
      const newInquiries = (inqRes.data ?? []).filter((r) => r.status === 'new')
      for (const r of newInquiries) {
        feed.push({
          id: `inq-${r.id}`,
          kind: 'join',
          title: `${r.full_name} requested ${r.preferred_plan || 'membership'}`,
          meta: `New Cash inquiry · ${formatDate(String(r.created_at).slice(0, 10))}`,
          time: r.created_at,
          target: 'inquiries',
        })
      }
      for (const u of upiRes.data ?? []) {
        feed.push({
          id: `upi-${u.id}`,
          kind: 'upi',
          title: `${u.full_name} submitted UPI ₹${Number(u.amount).toLocaleString('en-IN')}`,
          meta: `Pending UTR check · ${u.preferred_plan}`,
          time: u.created_at,
          target: 'settings',
        })
      }
      for (const p of payRes.data ?? []) {
        feed.push({
          id: `pay-${p.id}`,
          kind: 'payment',
          title: `₹${Number(p.amount).toLocaleString('en-IN')} received (${String(p.method).toUpperCase()})`,
          meta: `${p.member_name} · ${formatDate(p.payment_date)}`,
          time: p.created_at,
          target: 'payments',
        })
      }

      feed.sort((a, b) => String(b.time).localeCompare(String(a.time)))
      setItems(feed.slice(0, 8))
      setPendingCount(newInquiries.length + (upiRes.data?.length ?? 0))
    } catch {
      // keep silent
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!supabase) return undefined
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (!cancelled) loadAlerts()
    }, 0)
    const interval = window.setInterval(() => {
      if (!cancelled) loadAlerts()
    }, 60_000)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      window.clearInterval(interval)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase])

  return (
    <div className="admin-bell-wrap">
      <button
        aria-label="Open app notifications"
        className="sign-out-button admin-bell-btn"
        onClick={() => {
          setOpen((v) => !v)
          if (!open) loadAlerts()
        }}
        type="button"
      >
        <Bell size={16} aria-hidden="true" />
        {pendingCount > 0 && <span className="admin-bell-badge">{pendingCount}</span>}
      </button>

      {open && (
        <div className="admin-bell-panel" role="dialog" aria-label="Recent gym notifications">
          <div className="admin-bell-head">
            <strong>App Notifications</strong>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                aria-label="Refresh alerts"
                className="smart-icon-refresh"
                onClick={loadAlerts}
                type="button"
              >
                <RefreshCw size={12} />
              </button>
              <button
                aria-label="Close alerts"
                className="smart-icon-refresh"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X size={12} />
              </button>
            </div>
          </div>

          {loading && items.length === 0 ? (
            <p className="admin-bell-empty">Loading alerts…</p>
          ) : items.length === 0 ? (
            <p className="admin-bell-empty">All caught up! No new alerts.</p>
          ) : (
            <div className="admin-bell-list">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="admin-bell-item"
                  onClick={() => {
                    setOpen(false)
                    if (onNavigate && item.target) onNavigate(item.target)
                  }}
                >
                  <span className={`admin-bell-icon is-${item.kind}`}>
                    {item.kind === 'join' ? (
                      <UserPlus size={13} />
                    ) : item.kind === 'upi' ? (
                      <CheckCircle2 size={13} />
                    ) : (
                      <CreditCard size={13} />
                    )}
                  </span>
                  <span className="admin-bell-text">
                    <strong>{item.title}</strong>
                    <small>{item.meta}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
