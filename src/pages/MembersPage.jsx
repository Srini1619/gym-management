import { useEffect, useState } from 'react'
import { Camera, Copy, Edit3, Link2, Lock, LockOpen, Mail, MessageCircle, Plus, Search, Trash2, UsersRound, X } from 'lucide-react'
import {
  addDays,
  addMonths,
  formatCurrency,
  formatDate,
  getMembershipStatus,
  localDateISO,
} from '../lib/membership'
import { normalizeWhatsAppApiPhone } from '../lib/selfRegistration'
import {
  buildGymInvoiceParams,
  isWhatsAppSendSuccessful,
  whatsappFunctionErrorMessage,
} from '../lib/whatsapp'
import '../Modules.css'

const PAGE_SIZE = 50

function createEmptyForm(registrationInquiry) {
  const today = localDateISO()
  return {
    full_name: registrationInquiry?.full_name ?? '',
    phone_number: registrationInquiry?.phone_number ?? '',
    email: registrationInquiry?.email ?? '',
    age: registrationInquiry?.age != null ? String(registrationInquiry.age) : '',
    gender: registrationInquiry?.gender ?? '',
    join_date: today,
    membership_plan: registrationInquiry?.preferred_plan ?? '',
    membership_start_date: registrationInquiry?.preferred_start_date ?? today,
    membership_end_date: '',
    membership_fees: '',
    photo_path: '',
  }
}

function getFormFromMember(member) {
  return {
    full_name: member.full_name,
    phone_number: member.phone_number,
    email: member.email ?? '',
    age: member.age != null ? String(member.age) : '',
    gender: member.gender ?? '',
    join_date: member.join_date,
    membership_plan: member.membership_plan,
    membership_start_date: member.membership_start_date,
    membership_end_date: member.membership_end_date,
    membership_fees: String(member.membership_fees),
    photo_path: member.photo_path ?? '',
  }
}

function statusLabel(status) {
  return {
    active: 'Active',
    'expiring-soon': 'Expiring soon',
    expired: 'Expired',
    upcoming: 'Upcoming',
  }[status]
}

function MemberForm({
  adminUserId,
  member,
  onClose,
  onSaved,
  registrationInquiry,
  renewal = false,
  supabase,
}) {
  const [form, setForm] = useState(() =>
    member ? getFormFromMember(member) : createEmptyForm(registrationInquiry),
  )
  const [plans, setPlans] = useState([])
  const [plansState, setPlansState] = useState('loading')
  const [plansError, setPlansError] = useState('')
  const [saving, setSaving] = useState(false)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const photoPreviewUrl = form.photo_path && supabase
    ? supabase.storage.from('member-photos').getPublicUrl(form.photo_path).data?.publicUrl || ''
    : ''

  async function handlePhotoUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase) return
    setErrorMessage('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorMessage('Upload a JPG, PNG, or WebP photo for the member.')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrorMessage('Member photo must be 2 MB or smaller.')
      return
    }

    setPhotoUploading(true)
    try {
      const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
      const folder = member?.id || `new-${crypto.randomUUID()}`
      const nextPath = `admin/${folder}/${Date.now()}.${ext}`
      const { error: uploadError } = await supabase.storage
        .from('member-photos')
        .upload(nextPath, file, { upsert: true, contentType: file.type })
      if (uploadError) {
        throw new Error(uploadError.message)
      }
      setForm((current) => ({ ...current, photo_path: nextPath }))
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not upload photo. Apply migration 20261231000019_admin_member_photos.sql first.',
      )
    } finally {
      setPhotoUploading(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    async function loadPlans() {
      setPlansState('loading')
      setPlansError('')

      try {
        const { data, error } = await supabase
          .from('membership_plans')
          .select('name,duration_months,price')
          .order('duration_months', { ascending: true })
        if (error) {
          throw new Error(error.message)
        }

        const loadedPlans = data ?? []
        if (!cancelled) {
          setPlans(loadedPlans)
          setPlansState('ready')
          if (!member && loadedPlans.length > 0) {
            const initialPlan =
              loadedPlans.find((plan) => plan.name === registrationInquiry?.preferred_plan) ??
              loadedPlans[0]
            setForm((current) => ({
              ...current,
              membership_plan: initialPlan.name,
              membership_end_date: addMonths(current.membership_start_date, initialPlan.duration_months),
              membership_fees: String(initialPlan.price),
            }))
          } else if (renewal && member) {
            const renewalPlan = loadedPlans.find((plan) => plan.name === member.membership_plan)
            if (renewalPlan) {
              const today = localDateISO()
              const startDate = member.membership_end_date >= today
                ? addDays(member.membership_end_date, 1)
                : today
              setForm((current) => ({
                ...current,
                membership_plan: renewalPlan.name,
                membership_start_date: startDate,
                membership_end_date: addMonths(startDate, renewalPlan.duration_months),
                membership_fees: String(renewalPlan.price),
              }))
            }
          }
        }
      } catch (error) {
        if (!cancelled) {
          setPlansError(error instanceof Error ? error.message : 'Membership plans could not be loaded.')
          setPlansState('error')
        }
      }
    }

    loadPlans()
    return () => {
      cancelled = true
    }
  }, [supabase, member, renewal, registrationInquiry])

  const selectedPlan = plans.find((plan) => plan.name === form.membership_plan)
  const planOptions =
    member && form.membership_plan && !plans.some((plan) => plan.name === form.membership_plan)
      ? [...plans, { name: form.membership_plan, duration_months: null, price: null }]
      : plans

  function handleChange(event) {
    const { name, value } = event.target
    setForm((current) => {
      const next = { ...current, [name]: value }
      if (name === 'membership_plan' || name === 'membership_start_date') {
        const nextPlan = plans.find((plan) => plan.name === next.membership_plan)
        if (nextPlan?.duration_months) {
          next.membership_end_date = addMonths(next.membership_start_date, nextPlan.duration_months)
        }
        if (name === 'membership_plan' && nextPlan) {
          next.membership_fees = String(nextPlan.price)
        }
      }
      return next
    })
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setErrorMessage('')

    if (form.membership_end_date < form.membership_start_date) {
      setErrorMessage('The membership end date must be on or after the start date.')
      return
    }
    if (plansState === 'loading') {
      setErrorMessage('Wait for membership plans to finish loading.')
      return
    }
    if (!member && plansState !== 'ready') {
      setErrorMessage('Load membership plans before adding a member.')
      return
    }
    if (renewal && plansState !== 'ready') {
      setErrorMessage('Load membership plans before renewing this member.')
      return
    }
    const selectedPlanChanged = !member || renewal || form.membership_plan !== member.membership_plan
    if (
      plansState === 'ready' &&
      selectedPlanChanged &&
      (!selectedPlan || Number(selectedPlan.price) <= 0)
    ) {
      setErrorMessage('Choose a membership plan with a configured price before saving.')
      return
    }

    setSaving(true)
    const rawAge = String(form.age ?? '').trim()
    const parsedAge = rawAge ? Number(rawAge) : null
    if (parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 10 || parsedAge > 110)) {
      setSaving(false)
      setErrorMessage('Age must be a whole number between 10 and 110.')
      return
    }
    const payload = {
      ...form,
      full_name: form.full_name.trim(),
      phone_number: form.phone_number.trim(),
      email: form.email.trim() || null,
      age: parsedAge,
      gender: form.gender || null,
      membership_fees: Number(form.membership_fees),
      photo_path: form.photo_path || null,
    }

    try {
      const result = member
        ? await supabase
            .from('members')
            .update(payload)
            .eq('id', member.id)
            .select()
            .single()
        : await supabase.from('members').insert(payload).select().single()

      if (result.error) {
        setErrorMessage(
          result.error.code === '23505'
            ? 'A unique roll number could not be assigned. Please try again.'
            : result.error.message,
        )
        return
      }

      let approvalWarning = ''
      let notificationMessage = ''
      if (!member && registrationInquiry) {
        try {
          const { data: approvedInquiry, error: approvalError } = await supabase
            .from('member_inquiries')
            .update({
              status: 'approved',
              linked_member_id: result.data.id,
              reviewed_by: adminUserId,
              reviewed_at: new Date().toISOString(),
            })
            .eq('id', registrationInquiry.id)
            .in('status', ['new', 'contacted'])
            .select('id')
            .maybeSingle()
          if (approvalError) {
            approvalWarning = approvalError.message
          } else if (!approvedInquiry) {
            approvalWarning = 'The inquiry was already reviewed and could not be marked approved.'
          }
        } catch (error) {
          approvalWarning = error instanceof Error
            ? error.message
            : 'The inquiry could not be marked approved.'
        }
      }

      if (!member) {
        const phone = normalizeWhatsAppApiPhone(result.data.phone_number)
        if (/^\d{8,15}$/.test(phone)) {
          try {
            const { data: invoice, error: invoiceError } = await supabase.rpc(
              'get_public_invoice',
              { p_member_id: result.data.id },
            )
            if (invoiceError) {
              throw new Error(invoiceError.message)
            }
            if (!invoice?.member) {
              throw new Error('Invoice details could not be loaded for the new member.')
            }
            const { data: waResult, error: notificationError } = await supabase.functions.invoke(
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
            if (notificationError) {
              throw new Error(await whatsappFunctionErrorMessage(notificationError))
            }
            if (isWhatsAppSendSuccessful(waResult)) {
              notificationMessage = 'WhatsApp invoice sent (gym_invoice).'
            } else if (waResult?.error || waResult?.success === false || waResult?.status === 'failed') {
              throw new Error(
                typeof waResult?.message === 'string'
                  ? waResult.message
                  : 'Meta WhatsApp did not confirm the invoice message.',
              )
            } else {
              notificationMessage = 'WhatsApp invoice queued (check WhatsApp Alerts tab).'
            }
          } catch (notificationError) {
            notificationMessage = `WhatsApp invoice could not be queued: ${
              notificationError instanceof Error
                ? notificationError.message
                : 'Unknown notification error.'
            }`
          }
        } else {
          notificationMessage = 'Invalid phone number — WhatsApp invoice skipped.'
        }
      }

      onSaved(result.data, { approvalWarning, notificationMessage })
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'The member could not be saved.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose()
        }
      }}
    >
      <section
        className="member-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="member-dialog-title"
      >
        <div className="dialog-heading">
          <div>
            <p className="panel-kicker">
              {renewal
                ? 'Membership renewal'
                : registrationInquiry
                  ? 'Registration approval'
                  : member
                    ? 'Member details'
                    : 'New record'}
            </p>
            <h2 id="member-dialog-title">
              {renewal
                ? 'Renew membership'
                : registrationInquiry
                  ? 'Enroll inquiry'
                  : member
                    ? 'Edit member'
                    : 'Add a member'}
            </h2>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Close member form"
            onClick={onClose}
            disabled={saving}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form className="member-form" onSubmit={handleSubmit}>
          {registrationInquiry && (
            <p className="form-hint form-field-wide">
              Approving {registrationInquiry.full_name}'s request creates a member record through the admin workflow.
              The inquiry is marked approved after the member is saved.
            </p>
          )}
          <div
            className="form-field-wide"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: 12,
              borderRadius: 10,
              border: '1px solid var(--color-rule)',
              background: 'var(--color-canvas)',
            }}
          >
            {photoPreviewUrl ? (
              <img
                src={photoPreviewUrl}
                alt={form.full_name || 'Member preview'}
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '999px',
                  objectFit: 'cover',
                  border: '2px solid var(--color-primary-hover)',
                  flexShrink: 0,
                }}
              />
            ) : (
              <span
                className="member-initials"
                style={{ width: 56, height: 56, fontSize: 18, flexShrink: 0 }}
                aria-hidden="true"
              >
                {(form.full_name || 'M').trim().slice(0, 1).toUpperCase()}
              </span>
            )}
            <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 0 }}>
              <strong style={{ fontSize: 12, color: 'var(--color-cream)' }}>
                Member Profile Photo <small style={{ fontWeight: 500, color: 'var(--color-subtle)' }}>(Optional · JPG/PNG/WebP, max 2 MB)</small>
              </strong>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <label className="secondary-button" style={{ cursor: photoUploading ? 'wait' : 'pointer', minHeight: 32, padding: '0 12px' }}>
                  <Camera size={13} aria-hidden="true" />
                  {photoUploading ? 'Uploading…' : photoPreviewUrl ? 'Change Photo' : 'Upload Photo'}
                  <input
                    accept="image/jpeg,image/png,image/webp"
                    disabled={photoUploading || saving}
                    hidden
                    onChange={handlePhotoUpload}
                    type="file"
                  />
                </label>
                {photoPreviewUrl && (
                  <button
                    className="secondary-button"
                    disabled={photoUploading || saving}
                    onClick={() => setForm((current) => ({ ...current, photo_path: '' }))}
                    style={{ minHeight: 32, padding: '0 12px' }}
                    type="button"
                  >
                    <Trash2 size={13} aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
          <label className="form-field form-field-wide">
            <span>Member name</span>
            <input
              autoFocus
              autoComplete="name"
              maxLength={120}
              name="full_name"
              onChange={handleChange}
              required
              value={form.full_name}
            />
          </label>
          <label className="form-field">
            <span>Phone number</span>
            <input
              autoComplete="tel"
              maxLength={30}
              minLength={7}
              name="phone_number"
              onChange={handleChange}
              required
              type="tel"
              value={form.phone_number}
            />
          </label>
          <label className="form-field">
            <span>Email <small>Optional</small></span>
            <input
              autoComplete="email"
              maxLength={254}
              name="email"
              onChange={handleChange}
              type="email"
              value={form.email}
            />
          </label>
          <label className="form-field">
            <span>Age <small>Optional</small></span>
            <input
              inputMode="numeric"
              max={110}
              min={10}
              name="age"
              onChange={handleChange}
              placeholder="e.g. 24"
              step={1}
              type="number"
              value={form.age}
            />
          </label>
          <label className="form-field">
            <span>Gender <small>Optional</small></span>
            <select name="gender" onChange={handleChange} value={form.gender}>
              <option value="">Select gender</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </label>

          <label className="form-field">
            <span>Join date</span>
            <input name="join_date" onChange={handleChange} required type="date" value={form.join_date} />
          </label>
          <label className="form-field">
            <span>Membership plan</span>
            <select
              disabled={plansState === 'loading' || plansState === 'error'}
              name="membership_plan"
              onChange={handleChange}
              required
              value={form.membership_plan}
            >
              {!form.membership_plan && <option value="">Select a plan</option>}
              {planOptions.map(({ name, price }) => (
                <option key={name} value={name}>
                  {price === null ? `${name} (plan unavailable)` : `${name} — ${formatCurrency(price)}`}
                </option>
              ))}
            </select>
          </label>
          {plansError && (
            <p className="form-error form-field-wide" role="alert">
              Membership plans could not be loaded: {plansError}
            </p>
          )}
          {plansState === 'ready' && plans.length === 0 && (
            <p className="form-error form-field-wide" role="alert">
              No membership plans exist yet. Configure them on the Membership Plans page.
            </p>
          )}

          <label className="form-field">
            <span>Membership start</span>
            <input
              name="membership_start_date"
              onChange={handleChange}
              required
              type="date"
              value={form.membership_start_date}
            />
          </label>
          <label className="form-field">
            <span>Membership end</span>
            <input
              min={form.membership_start_date}
              name="membership_end_date"
              onChange={handleChange}
              required
              type="date"
              value={form.membership_end_date}
            />
          </label>

          <p className="form-hint form-field-wide">
            {renewal
              ? 'The renewal starts after the current end date, or today if the membership has expired. The selected plan sets the new fee and end date.'
              : 'Selecting a plan sets its current price and calculates the end date from its duration. You can adjust the dates and fee for this member.'}
          </p>

          <label className="form-field">
            <span>Membership fee (₹)</span>
            <input
              aria-label="Membership fee in Indian rupees"
              min="0"
              name="membership_fees"
              onChange={handleChange}
              required
              step="0.01"
              type="number"
              value={form.membership_fees}
            />
          </label>
          <div className="roll-number-note form-field-wide">
            <span>Roll number</span>
            <strong>{member?.roll_number ?? 'Assigned automatically from 100'}</strong>
          </div>
          <p className="form-hint form-field-wide">
            Payment status follows the current fee and recorded transactions. Record payments in Payments.
          </p>

          {errorMessage && <p className="form-error form-field-wide" role="alert">{errorMessage}</p>}

          <div className="dialog-actions form-field-wide">
            <button className="secondary-button" type="button" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button
              className="primary-button"
              type="submit"
              disabled={
                saving ||
                plansState === 'loading' ||
                ((!member || renewal) && plansState !== 'ready')
              }
            >
              {saving ? 'Saving…' : renewal ? 'Save renewal' : member ? 'Save changes' : 'Add member'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default function MembersPage({
  adminUserId,
  supabase,
  initialSearch = '',
  onRegistrationHandled,
  registrationInquiry = null,
  renewalMember = null,
  onRenewalHandled,
}) {
  const [members, setMembers] = useState([])
  const [search, setSearch] = useState(initialSearch)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [loadState, setLoadState] = useState(supabase ? 'loading' : 'unconfigured')
  const [errorMessage, setErrorMessage] = useState('')
  const [formMember, setFormMember] = useState(null)
  const [showForm, setShowForm] = useState(() => Boolean(registrationInquiry))
  const [deleteError, setDeleteError] = useState('')
  const [portalMemberIds, setPortalMemberIds] = useState(() => new Set())
  const [portalError, setPortalError] = useState('')
  const [portalMessage, setPortalMessage] = useState('')
  const [invitingMemberId, setInvitingMemberId] = useState(null)
  const [linkBusyId, setLinkBusyId] = useState(null)
  const [overrideBusyId, setOverrideBusyId] = useState(null)
  const [activationModal, setActivationModal] = useState(null)
  const [linkCopied, setLinkCopied] = useState(false)
  const [registrationNotice, setRegistrationNotice] = useState('')
  const today = localDateISO()

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabase.rpc('search_members', {
          p_search: search.trim(),
          p_limit: PAGE_SIZE,
          p_offset: page * PAGE_SIZE,
        })

        if (cancelled) {
          return
        }
        if (error) {
          setErrorMessage(error.message)
          setLoadState('error')
          return
        }

        const loadedMembers = data ?? []
        setMembers((current) =>
          page === 0 ? loadedMembers : [...current, ...loadedMembers],
        )
        setHasMore(loadedMembers.length === PAGE_SIZE)
        if (loadedMembers.length > 0) {
          const { data: portalLinks, error: portalLinksError } = await supabase
            .from('members')
            .select('id,auth_user_id')
            .in('id', loadedMembers.map((member) => member.id))
          if (cancelled) {
            return
          }
          if (portalLinksError) {
            setPortalError(portalLinksError.message)
          } else {
            setPortalError('')
            setPortalMemberIds((current) => {
              const next = page === 0 ? new Set() : new Set(current)
              for (const link of portalLinks ?? []) {
                if (link.auth_user_id) {
                  next.add(link.id)
                } else {
                  next.delete(link.id)
                }
              }
              return next
            })
          }
        } else if (page === 0) {
          setPortalMemberIds(new Set())
          setPortalError('')
        }
        setLoadState('ready')
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Member records could not be loaded.',
          )
          setLoadState('error')
        }
      }
    }, 180)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [supabase, search, page, refreshKey])

  function openAddForm() {
    setFormMember(null)
    setRegistrationNotice('')
    setShowForm(true)
    onRenewalHandled?.(null)
  }

  function closeForm() {
    setShowForm(false)
    setFormMember(null)
    onRenewalHandled?.(null)
    onRegistrationHandled?.()
  }

  function handleSaved(_member, { approvalWarning = '', notificationMessage = '' } = {}) {
    const approvalMessage = approvalWarning
      ? `Member was created, but the inquiry approval status could not be updated: ${approvalWarning}`
      : 'Inquiry approved and member record created.'
    setRegistrationNotice(
      registrationInquiry
        ? [approvalMessage, notificationMessage].filter(Boolean).join(' ')
        : notificationMessage || '',
    )
    closeForm()
    setLoadState('loading')
    setPage(0)
    setRefreshKey((current) => current + 1)
  }

  async function deleteMember(member) {
    if (!window.confirm(`Delete ${member.full_name} (${member.roll_number})? This cannot be undone.`)) {
      return
    }

    setDeleteError('')
    setLoadState('loading')
    try {
      const { error } = await supabase.from('members').delete().eq('id', member.id)
      if (error) {
        setDeleteError(error.message)
        setLoadState('ready')
        return
      }
      setPage(0)
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : 'The member could not be deleted.',
      )
      setLoadState('ready')
    }
  }

  async function inviteToPortal(member) {
    if (!member.email) {
      setPortalError(`${member.full_name} needs an email address before a portal invitation can be sent.`)
      return
    }
    if (portalMemberIds.has(member.id)) {
      return
    }
    if (!window.confirm(`Send a member portal invitation to ${member.email}? Supabase will email the sign-in link.`)) {
      return
    }

    setPortalError('')
    setPortalMessage('')
    setInvitingMemberId(member.id)
    try {
      const { data, error } = await supabase.functions.invoke('invite-member-portal', {
        body: {
          memberId: member.id,
          redirectTo: `${window.location.origin}/member-login`,
        },
      })
      if (error) {
        const message = await whatsappFunctionErrorMessage(error)
        throw new Error(message)
      }
      if (!data?.success) {
        throw new Error(data?.error || 'The member invitation was not confirmed.')
      }
      setPortalMemberIds((current) => new Set(current).add(member.id))
      setPortalMessage(data.message || `Invitation sent to ${member.email}.`)
    } catch (error) {
      setPortalError(
        error instanceof Error ? error.message : 'The member portal invitation could not be sent.',
      )
    } finally {
      setInvitingMemberId(null)
    }
  }

  async function generateInstantActivationLink(member) {
    if (!member.email) {
      setPortalError(`${member.full_name} needs an email address to generate an activation link.`)
      return
    }
    setPortalError('')
    setPortalMessage('')
    setLinkCopied(false)
    setLinkBusyId(member.id)
    try {
      const { data, error } = await supabase.functions.invoke('generate-member-activation-link', {
        body: {
          memberId: member.id,
          redirectTo: `${window.location.origin}/member-login`,
        },
      })
      if (error || !data?.actionLink) {
        const message = error
          ? await whatsappFunctionErrorMessage(error)
          : data?.error || 'Could not generate instant activation link.'
        throw new Error(message)
      }
      setPortalMemberIds((current) => new Set(current).add(member.id))
      setActivationModal({
        memberName: data.memberName || member.full_name,
        email: data.email || member.email,
        phoneNumber: data.phoneNumber || member.phone_number,
        actionLink: data.actionLink,
        linkType: data.linkType,
      })
    } catch (error) {
      setPortalError(
        error instanceof Error ? error.message : 'Could not generate activation link.',
      )
    } finally {
      setLinkBusyId(null)
    }
  }

  async function toggleExpiryOverride(member) {
    if (!supabase) return
    const nextAllowed = !member.expiry_override_allowed
    setPortalError('')
    setPortalMessage('')
    setOverrideBusyId(member.id)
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
      setPortalMessage(
        nextAllowed
          ? `Temporary portal & attendance access unlocked for ${member.full_name} (#${member.roll_number}).`
          : `Portal & attendance re-locked for ${member.full_name} (#${member.roll_number}).`,
      )
    } catch (error) {
      setPortalError(error instanceof Error ? error.message : 'Could not update expired access override.')
    } finally {
      setOverrideBusyId(null)
    }
  }

  async function copyActivationLink() {
    if (!activationModal?.actionLink) return
    try {
      await navigator.clipboard.writeText(activationModal.actionLink)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    } catch {
      window.prompt('Copy activation link:', activationModal.actionLink)
    }
  }

  return (
    <div className="dashboard-content members-page">
      <section className="welcome-row members-welcome" aria-labelledby="members-heading">
        <div>
          <p className="panel-kicker">Your member directory</p>
          <h1 id="members-heading">Members</h1>
          <p className="welcome-subtitle">Manage member details and membership dates.</p>
        </div>
        <button
          className="primary-button add-member-button"
          type="button"
          onClick={openAddForm}
          disabled={!supabase || loadState !== 'ready'}
        >
          <Plus size={16} aria-hidden="true" />
          Add member
        </button>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>Member management needs a Supabase connection.</strong>
          <span>Configure the project URL and public key, then apply the database migration to enable member records.</span>
        </div>
      )}
      {errorMessage && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Member records could not be loaded.</strong>
          <span>{errorMessage}</span>
        </div>
      )}
      {deleteError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>The member could not be deleted.</strong>
          <span>{deleteError}</span>
        </div>
      )}
      {portalError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Member portal invitation is unavailable.</strong>
          <span>{portalError}</span>
        </div>
      )}
      {portalMessage && (
        <div className="data-notice" role="status">
          <strong>{portalMessage}</strong>
        </div>
      )}
      {registrationNotice && (
        <div
          className={`data-notice${
            registrationNotice.startsWith('Member was created') ||
            registrationNotice.includes('Pending') ||
            registrationNotice.includes('could not be queued') ||
            registrationNotice.includes('not confirmed')
              ? ' data-notice-error'
              : ''
          }`}
          role="status"
        >
          <strong>{registrationNotice}</strong>
        </div>
      )}

      <section className="panel members-panel" aria-label="Member records">
        <div className="members-toolbar">
          <div className="members-count">
            <span className="members-count-icon"><UsersRound size={17} aria-hidden="true" /></span>
            <span>
              <strong>{loadState === 'ready' ? members.length : '—'}</strong>
              <small>{members.length === 1 ? 'member shown' : 'members shown'}</small>
            </span>
          </div>
          <label className="member-search">
            <Search size={16} aria-hidden="true" />
            <input
              aria-label="Search members by name, roll number, phone, or email"
              disabled={!supabase}
              maxLength={100}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(0)
                setErrorMessage('')
                if (supabase) {
                  setLoadState('loading')
                }
              }}
              placeholder="Search name, roll number, phone, or email"
              type="search"
              value={search}
            />
          </label>
        </div>

        <div className="members-table-wrap">
          <table className="members-table">
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Plan</th>
                <th scope="col">Membership ends</th>
                <th scope="col">Status</th>
                <th scope="col">Fee</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const status = getMembershipStatus(member, today)
                return (
                  <tr key={member.id}>
                    <td>
                      <div className="table-member">
                        {member.photo_path && supabase ? (
                          <img
                            src={supabase.storage.from('member-photos').getPublicUrl(member.photo_path).data?.publicUrl || ''}
                            alt={member.full_name}
                            className="member-initials"
                            style={{ objectFit: 'cover', border: '1px solid var(--color-primary-hover)' }}
                          />
                        ) : (
                          <span className="member-initials" aria-hidden="true">
                            {member.full_name.trim().slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <span className="table-member-copy">
                          <strong>{member.full_name}</strong>
                          <small>
                            {member.roll_number} · {member.phone_number}
                            {(member.age || member.gender)
                              ? ` · ${[member.age ? `${member.age} yrs` : '', member.gender].filter(Boolean).join(', ')}`
                              : ''}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td className="table-plan">
                      <strong>{member.membership_plan}</strong>
                      <small>Since {formatDate(member.membership_start_date)}</small>
                    </td>
                    <td>{formatDate(member.membership_end_date)}</td>
                    <td>
                      <span className={`membership-status status-${status}`}>
                        <span className="status-dot" />{statusLabel(status)}
                      </span>
                      {status === 'expired' && (
                        <small
                          style={{
                            display: 'block',
                            marginTop: 4,
                            fontSize: 10,
                            fontWeight: 600,
                            color: member.expiry_override_allowed ? '#fcd34d' : '#fca5a5',
                          }}
                        >
                          {member.expiry_override_allowed ? 'Override ON' : 'Locked'}
                        </small>
                      )}
                    </td>
                    <td>
                      <span className="table-fee">{formatCurrency(member.membership_fees)}</span>
                      <small className={`payment-state payment-${member.payment_status}`}>
                        {member.payment_status === 'paid' ? 'Paid' : 'Pending'}
                      </small>
                    </td>
                    <td>
                      <div className="row-actions">
                        {status === 'expired' && (
                          <button
                            className="icon-button"
                            type="button"
                            aria-label={
                              member.expiry_override_allowed
                                ? `Re-lock portal and attendance for ${member.full_name}`
                                : `Allow portal and attendance for expired member ${member.full_name}`
                            }
                            disabled={overrideBusyId === member.id}
                            title={
                              member.expiry_override_allowed
                                ? 'Re-lock portal & attendance'
                                : 'Allow expired member into portal & attendance'
                            }
                            onClick={() => toggleExpiryOverride(member)}
                          >
                            {member.expiry_override_allowed ? (
                              <Lock size={15} aria-hidden="true" />
                            ) : (
                              <LockOpen size={15} aria-hidden="true" />
                            )}
                          </button>
                        )}
                        {portalMemberIds.has(member.id) ? (
                          <span className="portal-linked-label" title="This member has a linked portal account">
                            Portal linked
                          </span>
                        ) : (
                          <button
                            className="icon-button portal-invite-action"
                            type="button"
                            aria-label={`Invite ${member.full_name} to the member portal`}
                            disabled={invitingMemberId === member.id || !member.email}
                            title={member.email ? 'Send member portal invitation email' : 'Add an email address before inviting'}
                            onClick={() => inviteToPortal(member)}
                          >
                            <Mail size={15} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={`Instant activation link for ${member.full_name}`}
                          disabled={linkBusyId === member.id || !member.email}
                          title={member.email ? 'Instant activation / password link for WhatsApp' : 'Add an email address first'}
                          onClick={() => generateInstantActivationLink(member)}
                        >
                          <Link2 size={15} aria-hidden="true" />
                        </button>
                        <button
                          className="icon-button"
                          type="button"
                          aria-label={`Edit ${member.full_name}`}
                          onClick={() => {
                            setFormMember(member)
                            setShowForm(true)
                          }}
                        >
                          <Edit3 size={15} aria-hidden="true" />
                        </button>
                        <button
                          className="icon-button delete-action"
                          type="button"
                          aria-label={`Delete ${member.full_name}`}
                          onClick={() => deleteMember(member)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {loadState === 'loading' && <p className="table-message">Loading member records…</p>}
        {loadState === 'ready' && members.length === 0 && (
          <p className="table-message">
            {search ? `No members match “${search}”.` : 'No members yet. Add a member to get started.'}
          </p>
        )}
        {loadState === 'unconfigured' && (
          <p className="table-message">Connect Supabase to load member records.</p>
        )}
        {loadState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load this list.</p>
        )}

        {hasMore && loadState === 'ready' && (
          <div className="members-load-more">
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setLoadState('loading')
                setPage((current) => current + 1)
              }}
            >
              Load more members
            </button>
          </div>
        )}
      </section>

      {(showForm || renewalMember) && supabase && (
        <MemberForm
          key={
            renewalMember
              ? `renewal-${renewalMember.id}`
              : registrationInquiry
                ? `registration-${registrationInquiry.id}`
                : formMember?.id ?? 'new-member'
          }
          adminUserId={adminUserId}
          member={renewalMember ?? formMember}
          onClose={closeForm}
          onSaved={handleSaved}
          registrationInquiry={registrationInquiry}
          renewal={Boolean(renewalMember)}
          supabase={supabase}
        />
      )}

      {activationModal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActivationModal(null)
          }}
        >
          <section
            aria-labelledby="activation-link-heading"
            aria-modal="true"
            className="member-dialog"
            role="dialog"
            style={{ maxWidth: 500 }}
          >
            <div className="dialog-heading">
              <div>
                <p className="panel-kicker">Instant Member Access (No email wait)</p>
                <h2 id="activation-link-heading">{activationModal.memberName}</h2>
                <p className="welcome-subtitle" style={{ margin: '4px 0 0', fontSize: 11 }}>
                  {activationModal.email} · {activationModal.linkType === 'invite' ? 'First-time activation' : 'Password reset'}
                </p>
              </div>
              <button
                aria-label="Close"
                className="icon-button"
                onClick={() => setActivationModal(null)}
                type="button"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <label className="form-field" style={{ marginTop: 10 }}>
              <span>One-time activation link</span>
              <input
                readOnly
                value={activationModal.actionLink}
                onFocus={(event) => event.target.select()}
              />
            </label>
            <p className="welcome-subtitle" style={{ fontSize: 10, margin: '8px 0 14px' }}>
              Opening this link verifies the member immediately and lets them create their password. Share only with this member.
            </p>
            <div className="dialog-actions">
              <button className="secondary-button" onClick={copyActivationLink} type="button">
                <Copy size={14} aria-hidden="true" />
                {linkCopied ? 'Copied!' : 'Copy link'}
              </button>
              <a
                className="primary-button"
                href={`https://wa.me/${normalizeWhatsAppApiPhone(activationModal.phoneNumber)}?text=${encodeURIComponent(
                  `Hi ${activationModal.memberName}, welcome to The Royal Fitness Manager! Tap this private link to activate your Member Portal and create your password:\n${activationModal.actionLink}`,
                )}`}
                rel="noreferrer"
                target="_blank"
              >
                <MessageCircle size={14} aria-hidden="true" />
                Send on WhatsApp
              </a>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
