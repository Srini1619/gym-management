import { useState } from 'react'
import { Bell, BellRing } from 'lucide-react'

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/')
  const raw = window.atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i)
  }
  return output
}

export default function PushAlertButton({ supabase, userId, memberId }) {
  const supported = typeof window !== 'undefined' && 'Notification' in window
  const [permission, setPermission] = useState(() => (supported ? Notification.permission : 'denied'))
  const [busy, setBusy] = useState(false)

  if (!supported) {
    return null
  }

  async function enableAlerts() {
    setBusy(true)
    try {
      const result = await Notification.requestPermission()
      setPermission(result)
      if (result !== 'granted') return

      const reg = await navigator.serviceWorker?.ready
      const vapidKey = String(import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim()
      if (reg && vapidKey && supabase) {
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        })
        const json = sub.toJSON()
        if (json?.endpoint && json?.keys?.p256dh && json?.keys?.auth) {
          await supabase.from('push_subscriptions').upsert(
            {
              user_id: userId || null,
              member_id: memberId || null,
              endpoint: json.endpoint,
              p256dh: json.keys.p256dh,
              auth_key: json.keys.auth,
              user_agent: navigator.userAgent.slice(0, 200),
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'endpoint' },
          )
        }
      }

      if (reg?.showNotification) {
        await reg.showNotification('The Royal Fitness Manager Alerts ON 💪', {
          body: 'You’ll get free workout, streak & renewal notifications right here.',
          icon: '/icon-192.svg',
          badge: '/icon-192.svg',
        })
      }
    } catch {
      // keep silent; permission state already updated
    } finally {
      setBusy(false)
    }
  }

  const enabled = permission === 'granted'
  return (
    <button
      className="secondary-button"
      disabled={busy}
      onClick={enableAlerts}
      title={enabled ? 'Push alerts enabled (tap to test)' : 'Enable free lock-screen workout & renewal alerts'}
      type="button"
      aria-label={enabled ? 'Alerts enabled' : 'Enable push alerts'}
      style={enabled ? { borderColor: 'rgb(34 197 94 / 45%)', color: '#86efac' } : undefined}
    >
      {enabled ? <BellRing size={14} aria-hidden="true" /> : <Bell size={14} aria-hidden="true" />}
      <span className="mp-btn-label">{enabled ? 'Alerts ON' : 'Alerts'}</span>
    </button>
  )
}
