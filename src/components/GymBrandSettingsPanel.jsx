import { useEffect, useState } from 'react'
import { Building2, ImagePlus, Save, Trash2, TriangleAlert } from 'lucide-react'
import { useGymBrand } from './useGymBrand'
import GymLogo from './GymLogo'
import { splitBrandName, validateBrandSettings } from '../lib/brand'

const MAX_LOGO_BYTES = 2 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']

export default function GymBrandSettingsPanel({ supabase, userId }) {
  const { brand, refreshBrand, applyLocalBrand } = useGymBrand()
  const [name, setName] = useState(brand.name)
  const [tagline, setTagline] = useState(brand.tagline)
  const [phone, setPhone] = useState(brand.phone)
  const [email, setEmail] = useState(brand.email)
  const [address, setAddress] = useState(brand.address)
  const [hours, setHours] = useState(brand.hours)
  const [capacity, setCapacity] = useState(String(brand.capacity ?? 40))
  const [publicBaseUrl, setPublicBaseUrl] = useState(brand.publicBaseUrl)
  const [logoPath, setLogoPath] = useState(brand.logoPath)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState(brand.logoUrl)
  const [logoBusy, setLogoBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [clearBusy, setClearBusy] = useState(false)

  useEffect(() => {
    if (!supabase) return undefined
    let cancelled = false
    supabase
      .from('gym_public_settings')
      .select('gym_name,gym_tagline,gym_phone,gym_email,gym_address,gym_hours,gym_logo_path,gym_capacity,public_base_url')
      .eq('id', true)
      .maybeSingle()
      .then(({ data, error: fetchError }) => {
        if (cancelled || fetchError || !data) return
        setName(data.gym_name || 'The Royal Fitness Manager')
        setTagline(data.gym_tagline || 'Train with intent')
        setPhone(data.gym_phone || '')
        setEmail(data.gym_email || '')
        setAddress(data.gym_address || '')
        setHours(data.gym_hours || '')
        setCapacity(String(data.gym_capacity ?? 40))
        setPublicBaseUrl(data.public_base_url || '')
        setLogoPath(data.gym_logo_path || '')
        if (data.gym_logo_path) {
          const url = supabase.storage.from('gym-branding').getPublicUrl(data.gym_logo_path).data?.publicUrl || ''
          setLogoPreviewUrl(url)
        } else {
          setLogoPreviewUrl('')
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [supabase])

  async function handleLogoUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase) return
    setError('')
    setMessage('')
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Upload a PNG, JPG, WebP, or SVG logo image.')
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError('Logo image must be 2 MB or smaller.')
      return
    }

    setLogoBusy(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png'
      const nextPath = `logo-${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage
        .from('gym-branding')
        .upload(nextPath, file, { upsert: true, contentType: file.type })
      if (uploadError) throw new Error(uploadError.message)

      const url = supabase.storage.from('gym-branding').getPublicUrl(nextPath).data?.publicUrl || ''
      const { error: dbError } = await supabase
        .from('gym_public_settings')
        .upsert({ id: true, gym_logo_path: nextPath, updated_by: userId || null }, { onConflict: 'id' })
      if (dbError) throw new Error(dbError.message)

      setLogoPath(nextPath)
      setLogoPreviewUrl(url)
      applyLocalBrand({ logoPath: nextPath, logoUrl: url })
      refreshBrand()
      setMessage('Gym logo updated across the entire website, portal & invoices!')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed. Apply migration 20261231000018_white_label_branding.sql first.')
    } finally {
      setLogoBusy(false)
    }
  }

  async function handleRemoveLogo() {
    if (!supabase) return
    setLogoBusy(true)
    setError('')
    setMessage('')
    try {
      const { error: dbError } = await supabase
        .from('gym_public_settings')
        .upsert({ id: true, gym_logo_path: null, updated_by: userId || null }, { onConflict: 'id' })
      if (dbError) throw new Error(dbError.message)
      setLogoPath('')
      setLogoPreviewUrl('')
      applyLocalBrand({ logoPath: '', logoUrl: '' })
      refreshBrand()
      setMessage('Custom logo removed — reverted to default emblem.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove logo.')
    } finally {
      setLogoBusy(false)
    }
  }

  async function handleSaveBrand(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    const validationError = validateBrandSettings({
      name,
      tagline,
      phone,
      email,
      capacity,
      publicBaseUrl,
    })
    if (validationError) {
      setError(validationError)
      return
    }
    if (!supabase) {
      setError('Connect Supabase before saving branding settings.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        id: true,
        gym_name: name.trim(),
        gym_tagline: tagline.trim() || 'Train with intent',
        gym_phone: phone.trim() || null,
        gym_email: email.trim() || null,
        gym_address: address.trim() || null,
        gym_hours: hours.trim() || null,
        gym_capacity: Math.round(Number(capacity)),
        public_base_url: publicBaseUrl.trim().replace(/\/+$/, '') || null,
        gym_logo_path: logoPath || null,
        updated_by: userId || null,
      }
      const { error: saveError } = await supabase
        .from('gym_public_settings')
        .upsert(payload, { onConflict: 'id' })
      if (saveError) throw new Error(saveError.message)

      applyLocalBrand({
        name: payload.gym_name,
        tagline: payload.gym_tagline,
        phone: payload.gym_phone || '',
        email: payload.gym_email || '',
        address: payload.gym_address || '',
        hours: payload.gym_hours || '',
        capacity: payload.gym_capacity,
        publicBaseUrl: payload.public_base_url || '',
        logoPath: payload.gym_logo_path || '',
        logoUrl: logoPreviewUrl,
      })
      refreshBrand()
      setMessage(`Ownership branding updated! "${payload.gym_name}" is now live everywhere in 1 second.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save branding. Apply migration 20261231000018_white_label_branding.sql first.')
    } finally {
      setSaving(false)
    }
  }

  async function handleClearDemoData() {
    if (!supabase) return
    const typed = window.prompt(
      'This deletes ONLY synthetic demo members (@gymdemo.local) and demo seed expenses.\nType CLEAR DEMO to confirm:',
    )
    if (typed !== 'CLEAR DEMO') return
    setClearBusy(true)
    setError('')
    setMessage('')
    try {
      const { data, error: rpcError } = await supabase.rpc('clear_demo_gym_data')
      if (rpcError) throw new Error(rpcError.message)
      setMessage(
        `Demo cleanup done! Removed ${data?.members_deleted ?? 0} demo members and ${data?.expenses_deleted ?? 0} demo expenses. Ready for handover!`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear demo data.')
    } finally {
      setClearBusy(false)
    }
  }

  const wordmark = splitBrandName(name)

  return (
    <section className="panel settings-panel" aria-labelledby="brand-settings-heading">
      <div className="settings-panel-heading">
        <span className="settings-panel-icon"><Building2 size={18} aria-hidden="true" /></span>
        <div>
          <p className="panel-kicker">1-Second White-Label &amp; Ownership Transfer</p>
          <h2 id="brand-settings-heading">Gym Brand &amp; Handover</h2>
        </div>
        <span className="settings-status-pill is-live">Instant Switch</span>
      </div>
      <p className="settings-copy">
        Change gym name, logo, tagline, phone, email, address, timings, and capacity once here — it instantly updates
        the <strong>Website</strong>, <strong>Admin</strong>, <strong>Member Portal</strong>, <strong>Digital Pass</strong>,{' '}
        <strong>QR Posters</strong>, <strong>Invoices</strong>, and all <strong>Welcome / Invoice / Expiry Emails</strong>.
      </p>

      {error && <div className="data-notice data-notice-error" role="alert"><strong>{error}</strong></div>}
      {message && <div className="data-notice settings-success" role="status"><strong>{message}</strong></div>}

      <div className="settings-upi-layout">
        <form className="settings-upi-form" onSubmit={handleSaveBrand}>
          <label className="form-field">
            <span>Gym Name</span>
            <input
              maxLength={80}
              onChange={(event) => {
                setName(event.target.value)
                setError('')
                setMessage('')
              }}
              placeholder="e.g. Kumbakonam Iron Club"
              required
              value={name}
            />
          </label>
          <label className="form-field">
            <span>Tagline</span>
            <input
              maxLength={120}
              onChange={(event) => setTagline(event.target.value)}
              placeholder="e.g. Train with intent"
              value={tagline}
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <label className="form-field">
              <span>Owner Phone / WhatsApp</span>
              <input
                maxLength={32}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+91 98765 43210"
                value={phone}
              />
            </label>
            <label className="form-field">
              <span>Owner Support / Alert Email</span>
              <input
                maxLength={254}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="owner@yourgym.in"
                type="email"
                value={email}
              />
            </label>
          </div>
          <label className="form-field">
            <span>Gym Address</span>
            <input
              maxLength={220}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="No. 12, Main Road, Kumbakonam, TN"
              value={address}
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
            <label className="form-field">
              <span>Opening Hours</span>
              <input
                maxLength={120}
                onChange={(event) => setHours(event.target.value)}
                placeholder="5:30 AM – 10:00 PM"
                value={hours}
              />
            </label>
            <label className="form-field">
              <span>Floor Capacity</span>
              <input
                max={2000}
                min={1}
                onChange={(event) => setCapacity(event.target.value)}
                required
                type="number"
                value={capacity}
              />
            </label>
          </div>
          <label className="form-field">
            <span>Public Website URL <small>For invoice &amp; renewal email links</small></span>
            <input
              onChange={(event) => setPublicBaseUrl(event.target.value)}
              placeholder="https://gym-management-inky-psi.vercel.app"
              spellCheck={false}
              type="url"
              value={publicBaseUrl}
            />
          </label>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="secondary-button" style={{ cursor: logoBusy ? 'wait' : 'pointer' }}>
              <ImagePlus size={14} aria-hidden="true" />
              {logoBusy ? 'Uploading…' : logoPreviewUrl ? 'Change Logo' : 'Upload Gym Logo'}
              <input
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                disabled={!supabase || logoBusy}
                hidden
                onChange={handleLogoUpload}
                type="file"
              />
            </label>
            {logoPreviewUrl && (
              <button
                className="secondary-button"
                disabled={logoBusy}
                onClick={handleRemoveLogo}
                type="button"
              >
                <Trash2 size={14} aria-hidden="true" />
                Reset Logo
              </button>
            )}
          </div>

          <div className="settings-form-actions">
            <small>Updates live across every page &amp; email instantly.</small>
            <button
              className="primary-button"
              disabled={!supabase || saving}
              type="submit"
            >
              <Save size={14} aria-hidden="true" />
              {saving ? 'Switching…' : 'Save & Switch Ownership'}
            </button>
          </div>
        </form>

        <div
          style={{
            display: 'grid',
            gap: 12,
            alignContent: 'start',
          }}
        >
          <div
            style={{
              padding: 18,
              borderRadius: 12,
              border: '1px solid rgb(20 184 166 / 38%)',
              background: 'linear-gradient(155deg, rgb(13 148 136 / 14%), transparent 60%), var(--color-canvas)',
              display: 'grid',
              gap: 12,
            }}
          >
            <p className="panel-kicker" style={{ margin: 0 }}>Live Brand Preview</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <GymLogo logoUrl={logoPreviewUrl} size={42} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: 19, letterSpacing: '0.03em', color: 'var(--color-cream)', lineHeight: 1.05 }}>
                  {wordmark.primary}
                  <span style={{ color: 'var(--color-primary-bright)' }}>{wordmark.accent}</span>
                </div>
                <small style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--color-muted)' }}>
                  {tagline.trim() || 'Train with intent'}
                </small>
              </div>
            </div>
            <div
              style={{
                borderTop: '1px solid var(--color-rule)',
                paddingTop: 10,
                display: 'grid',
                gap: 4,
                fontSize: 11,
                color: 'var(--color-secondary)',
              }}
            >
              <span><strong style={{ color: 'var(--color-cream)' }}>Address:</strong> {address.trim() || 'To be added'}</span>
              <span><strong style={{ color: 'var(--color-cream)' }}>Phone:</strong> {phone.trim() || 'To be added'}</span>
              <span><strong style={{ color: 'var(--color-cream)' }}>Email:</strong> {email.trim() || 'To be added'}</span>
              <span><strong style={{ color: 'var(--color-cream)' }}>Hours:</strong> {hours.trim() || 'To be confirmed'}</span>
              <span><strong style={{ color: 'var(--color-cream)' }}>Email sign-off:</strong> Regards, {(name.trim() || 'THE ROYAL FITNESS MANAGER').toUpperCase()}</span>
            </div>
          </div>

          <div
            style={{
              padding: 14,
              borderRadius: 10,
              border: '1px solid rgb(248 113 113 / 32%)',
              background: 'rgb(239 68 68 / 6%)',
              display: 'grid',
              gap: 8,
            }}
          >
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#fca5a5' }}>
              <TriangleAlert size={14} aria-hidden="true" />
              Handover Cleanup
            </strong>
            <small style={{ fontSize: 11, color: 'var(--color-secondary)', lineHeight: 1.5 }}>
              Removes only test members (<code>@gymdemo.local</code>) and demo expenses before client handover. Real members are untouched.
            </small>
            <button
              className="secondary-button"
              disabled={!supabase || clearBusy}
              onClick={handleClearDemoData}
              style={{ justifySelf: 'start', borderColor: 'rgb(248 113 113 / 40%)', color: '#fca5a5' }}
              type="button"
            >
              <Trash2 size={13} aria-hidden="true" />
              {clearBusy ? 'Clearing…' : 'Clear Demo Data'}
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
