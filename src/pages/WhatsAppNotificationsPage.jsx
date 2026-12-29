import { useEffect, useMemo, useState } from 'react'
import { MessageSquareText, Send, ShieldCheck } from 'lucide-react'
import { formatDate } from '../lib/membership'
import { WHATSAPP_TEMPLATES, whatsappTemplateLabel } from '../lib/whatsapp'
import '../Modules.css'

const LOG_COLUMNS =
  'id,member_name,roll_number,phone_number,template_key,message_body,status,provider_message_id,error_message,created_at,sent_at'

function errorText(error, fallback) {
  return error instanceof Error ? error.message : fallback
}

function statusLabel(status) {
  return {
    pending: 'Pending',
    sent: 'Sent',
    failed: 'Failed',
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

export default function WhatsAppNotificationsPage({ supabase, userId }) {
  const [templates, setTemplates] = useState([])
  const [savedTemplates, setSavedTemplates] = useState([])
  const [templateState, setTemplateState] = useState(supabase ? 'loading' : 'unconfigured')
  const [templateError, setTemplateError] = useState('')
  const [members, setMembers] = useState([])
  const [memberState, setMemberState] = useState(supabase ? 'loading' : 'unconfigured')
  const [memberError, setMemberError] = useState('')
  const [logs, setLogs] = useState([])
  const [logState, setLogState] = useState(supabase ? 'loading' : 'unconfigured')
  const [logError, setLogError] = useState('')
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('welcome')
  const [payments, setPayments] = useState([])
  const [paymentState, setPaymentState] = useState('idle')
  const [paymentError, setPaymentError] = useState('')
  const [selectedPaymentId, setSelectedPaymentId] = useState('')
  const [saveState, setSaveState] = useState('idle')
  const [saveMessage, setSaveMessage] = useState('')
  const [saveError, setSaveError] = useState('')
  const [sendState, setSendState] = useState('idle')
  const [sendMessage, setSendMessage] = useState('')
  const [sendError, setSendError] = useState('')
  const [confirmSend, setConfirmSend] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let cancelled = false

    async function loadPageData() {
      setTemplateState('loading')
      setMemberState('loading')
      setLogState('loading')
      setTemplateError('')
      setMemberError('')
      setLogError('')

      const [templateResult, memberResult, logResult] = await Promise.all([
        supabase
          .from('whatsapp_templates')
          .select('template_key,body,updated_at')
          .order('template_key', { ascending: true }),
        supabase
          .from('members')
          .select('id,full_name,roll_number,phone_number')
          .order('full_name', { ascending: true })
          .limit(500),
        supabase
          .from('whatsapp_notification_logs')
          .select(LOG_COLUMNS)
          .order('created_at', { ascending: false })
          .limit(100),
      ])

      if (cancelled) {
        return
      }

      if (templateResult.error) {
        setTemplateError(templateResult.error.message)
        setTemplateState('error')
      } else {
        const rows = templateResult.data ?? []
        const keys = new Set(rows.map((row) => row.template_key))
        const missing = WHATSAPP_TEMPLATES
          .filter((template) => !keys.has(template.key))
          .map((template) => template.label)
        setTemplates(rows)
        setSavedTemplates(rows)
        setTemplateState(missing.length > 0 ? 'error' : 'ready')
        if (missing.length > 0) {
          setTemplateError(`Missing templates: ${missing.join(', ')}. Reapply the WhatsApp migration.`)
        }
      }

      if (memberResult.error) {
        setMemberError(memberResult.error.message)
        setMemberState('error')
      } else {
        const rows = memberResult.data ?? []
        setMembers(rows)
        setMemberState('ready')
        setSelectedMemberId((current) => current || rows[0]?.id || '')
      }

      if (logResult.error) {
        setLogError(logResult.error.message)
        setLogState('error')
      } else {
        setLogs(logResult.data ?? [])
        setLogState('ready')
      }
    }

    loadPageData().catch((error) => {
      if (!cancelled) {
        setTemplateError(errorText(error, 'WhatsApp settings could not be loaded.'))
        setMemberError(errorText(error, 'Members could not be loaded.'))
        setLogError(errorText(error, 'Notification history could not be loaded.'))
        setTemplateState('error')
        setMemberState('error')
        setLogState('error')
      }
    })

    return () => {
      cancelled = true
    }
  }, [supabase, refreshKey])

  useEffect(() => {
    if (!supabase || selectedTemplateKey !== 'payment_confirmation' || !selectedMemberId) {
      return undefined
    }

    let cancelled = false

    supabase
      .from('payments')
      .select('id,receipt_number,amount,payment_date')
      .eq('member_id', selectedMemberId)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (cancelled) {
          return
        }
        if (error) {
          setPaymentState('error')
          setPaymentError(error.message)
          return
        }
        const rows = data ?? []
        setPayments(rows)
        setSelectedPaymentId(rows[0]?.id ?? '')
        setPaymentState('ready')
      })
      .catch((error) => {
        if (!cancelled) {
          setPaymentState('error')
          setPaymentError(errorText(error, 'Payment records could not be loaded.'))
        }
      })

    return () => {
      cancelled = true
    }
  }, [supabase, selectedTemplateKey, selectedMemberId])

  const selectedMember = useMemo(
    () => members.find((member) => member.id === selectedMemberId),
    [members, selectedMemberId],
  )
  const selectedTemplate = useMemo(
    () => templates.find((template) => template.template_key === selectedTemplateKey),
    [templates, selectedTemplateKey],
  )
  const templatesReady = templateState === 'ready' && templates.length === WHATSAPP_TEMPLATES.length
  const hasUnsavedTemplates = templatesReady && templates.some((template) =>
    savedTemplates.find((saved) => saved.template_key === template.template_key)?.body !== template.body,
  )
  const canSend = Boolean(
    supabase &&
    selectedMember &&
    selectedTemplate &&
    templatesReady &&
    !hasUnsavedTemplates &&
    memberState === 'ready' &&
    saveState !== 'saving' &&
    sendState !== 'sending' &&
    (selectedTemplateKey !== 'payment_confirmation' ||
      (paymentState === 'ready' && selectedPaymentId)),
  )

  function updateTemplate(templateKey, body) {
    setTemplates((current) => current.map((template) =>
      template.template_key === templateKey ? { ...template, body } : template,
    ))
    setSaveMessage('')
    setSaveError('')
  }

  function changeTemplate(templateKey) {
    setSelectedTemplateKey(templateKey)
    setPaymentError('')
    setSendError('')
    setPayments([])
    setSelectedPaymentId('')
    setPaymentState(
      templateKey === 'payment_confirmation' && selectedMemberId ? 'loading' : 'idle',
    )
  }

  function changeMember(memberId) {
    setSelectedMemberId(memberId)
    setPaymentError('')
    setSendError('')
    setPayments([])
    setSelectedPaymentId('')
    setPaymentState(
      selectedTemplateKey === 'payment_confirmation' && memberId ? 'loading' : 'idle',
    )
  }

  async function saveTemplates(event) {
    event.preventDefault()
    if (!supabase || !templatesReady) {
      return
    }

    setSaveState('saving')
    setSaveError('')
    setSaveMessage('')
    try {
      const savedRows = templates.map(({ template_key, body }) => ({
        template_key,
        body: body.trim(),
        updated_by: userId,
      }))
      const { error } = await supabase
        .from('whatsapp_templates')
        .upsert(savedRows, { onConflict: 'template_key' })
      if (error) {
        throw new Error(error.message)
      }
      setTemplates(savedRows)
      setSavedTemplates(savedRows)
      setSaveMessage('Message templates saved.')
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setSaveError(errorText(error, 'Message templates could not be saved.'))
    } finally {
      setSaveState('idle')
    }
  }

  function requestSend(event) {
    event.preventDefault()
    setSendError('')
    setSendMessage('')
    setConfirmSend(true)
  }

  async function sendNotification() {
    if (!canSend) {
      return
    }

    setConfirmSend(false)
    setSendState('sending')
    setSendError('')
    setSendMessage('')
    try {
      const body = {
        memberId: selectedMember.id,
        templateKey: selectedTemplateKey,
        ...(selectedTemplateKey === 'payment_confirmation'
          ? { paymentId: selectedPaymentId }
          : {}),
      }
      const { data, error } = await supabase.functions.invoke('send-whatsapp-notification', { body })
      if (error) {
        throw new Error(error.message)
      }
      if (data?.status === 'sent') {
        setSendMessage(`WhatsApp accepted the message for ${selectedMember.full_name}.`)
      } else if (data?.status === 'pending') {
        setSendMessage(data.message || 'No message was sent. The notification remains pending.')
      } else {
        throw new Error(data?.message || 'The notification did not reach a confirmed sent or pending state.')
      }
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setSendError(errorText(error, 'The notification could not be sent or logged.'))
      setRefreshKey((current) => current + 1)
    } finally {
      setSendState('idle')
    }
  }

  return (
    <div className="dashboard-content whatsapp-page">
      <section className="welcome-row whatsapp-welcome" aria-labelledby="whatsapp-heading">
        <div>
          <p className="panel-kicker">Member communications</p>
          <h1 id="whatsapp-heading">WhatsApp notifications</h1>
          <p className="welcome-subtitle">
            Manage message templates and review delivery history.
          </p>
        </div>
        <span className="whatsapp-security-label">
          <ShieldCheck size={15} aria-hidden="true" />
          Credentials stay server-side
        </span>
      </section>

      {!supabase && (
        <div className="data-notice" role="status">
          <strong>WhatsApp settings need a Supabase connection.</strong>
          <span>Connect the project and apply the member portal and WhatsApp migration.</span>
        </div>
      )}
      {templateError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Message templates could not be loaded.</strong>
          <span>{templateError}</span>
        </div>
      )}
      {memberError && (
        <div className="data-notice data-notice-error" role="alert">
          <strong>Member list could not be loaded.</strong>
          <span>{memberError}</span>
        </div>
      )}

      <div className="data-notice whatsapp-setup-notice" role="note">
        <strong>Sending is not simulated.</strong>
        <span>
          The Edge Function sends only when its WhatsApp credentials are configured. Otherwise it records a Pending notification and confirms that no message was sent.
        </span>
      </div>

      <section className="whatsapp-workspace" aria-label="WhatsApp message setup">
        <form className="panel whatsapp-template-panel" onSubmit={saveTemplates}>
          <div className="whatsapp-panel-heading">
            <div>
              <p className="panel-kicker">Message content</p>
              <h2>Templates</h2>
            </div>
            <MessageSquareText size={17} aria-hidden="true" />
          </div>
          <p className="whatsapp-template-help">
            Use fields such as {'{{member_name}}'}, {'{{roll_number}}'}, {'{{membership_plan}}'}, {'{{membership_end_date}}'}, {'{{preferred_start_date}}'}, {'{{reference_id}}'}, {'{{amount}}'}, and {'{{receipt_number}}'}.
          </p>

          <div className="whatsapp-template-list">
            {WHATSAPP_TEMPLATES.map((definition) => {
              const template = templates.find((item) => item.template_key === definition.key)
              return (
                <label className="whatsapp-template-field" key={definition.key}>
                  <span>
                    <strong>{definition.label}</strong>
                    <small>{definition.description}</small>
                  </span>
                  <textarea
                    disabled={!template || templateState !== 'ready' || saveState === 'saving'}
                    maxLength={4096}
                    onChange={(event) => updateTemplate(definition.key, event.target.value)}
                    required
                    rows={3}
                    value={template?.body ?? ''}
                  />
                  <small className="whatsapp-character-count">
                    {template?.body?.length ?? 0}/4096
                  </small>
                </label>
              )
            })}
          </div>
          {saveError && (
            <div className="data-notice data-notice-error whatsapp-inline-notice" role="alert">
              <strong>Templates were not saved.</strong><span>{saveError}</span>
            </div>
          )}
          {saveMessage && (
            <div className="data-notice whatsapp-inline-notice" role="status">
              <strong>{saveMessage}</strong>
            </div>
          )}
          <div className="whatsapp-template-actions">
            <span>{templateState === 'ready' ? 'Changes are stored in Supabase.' : 'Waiting for templates to load.'}</span>
            <button
              className="primary-button"
              disabled={!templatesReady || saveState === 'saving'}
              type="submit"
            >
              {saveState === 'saving' ? 'Saving…' : 'Save templates'}
            </button>
          </div>
        </form>

        <aside className="panel whatsapp-send-panel">
          <div className="whatsapp-panel-heading">
            <div>
              <p className="panel-kicker">Admin action</p>
              <h2>Send or queue</h2>
            </div>
            <Send size={16} aria-hidden="true" />
          </div>
          <p className="whatsapp-send-copy">
            Choose a saved template and member. Save template edits before sending; each send is confirmed before the Edge Function is called.
          </p>
          {hasUnsavedTemplates && (
            <p className="whatsapp-unsaved-note" role="status">
              Save template changes before sending.
            </p>
          )}
          {memberError && (
            <div className="data-notice data-notice-error whatsapp-inline-notice" role="alert">
              <strong>Members are unavailable.</strong><span>{memberError}</span>
            </div>
          )}
          <form className="whatsapp-send-form" onSubmit={requestSend}>
            <label className="form-field">
              <span>Member</span>
              <select
                disabled={memberState !== 'ready' || members.length === 0}
                onChange={(event) => changeMember(event.target.value)}
                required
                value={selectedMemberId}
              >
                {members.length === 0 && <option value="">No members available</option>}
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.full_name} — {member.roll_number}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Message type</span>
              <select
                onChange={(event) => changeTemplate(event.target.value)}
                required
                value={selectedTemplateKey}
              >
                {WHATSAPP_TEMPLATES.map((template) => (
                  <option key={template.key} value={template.key}>{template.label}</option>
                ))}
              </select>
            </label>
            {selectedTemplateKey === 'payment_confirmation' && (
              <label className="form-field">
                <span>Recorded payment</span>
                <select
                  disabled={paymentState !== 'ready' || payments.length === 0}
                  onChange={(event) => setSelectedPaymentId(event.target.value)}
                  required
                  value={selectedPaymentId}
                >
                  {payments.length === 0 && <option value="">No recorded payments</option>}
                  {payments.map((payment) => (
                    <option key={payment.id} value={payment.id}>
                      {payment.receipt_number} — {formatDate(payment.payment_date)}
                    </option>
                  ))}
                </select>
                {paymentError && (
                  <small className="form-error">{paymentError}</small>
                )}
              </label>
            )}
            {selectedMember && (
              <div className="whatsapp-recipient">
                <span>Recipient</span>
                <strong>{selectedMember.phone_number}</strong>
              </div>
            )}
            {sendError && (
              <div className="data-notice data-notice-error whatsapp-inline-notice" role="alert">
                <strong>No sent status was confirmed.</strong><span>{sendError}</span>
              </div>
            )}
            {sendMessage && (
              <div className="data-notice whatsapp-inline-notice" role="status">
                <strong>{sendMessage}</strong>
              </div>
            )}
            <button className="primary-button whatsapp-send-button" disabled={!canSend} type="submit">
              <Send size={14} aria-hidden="true" />
              {sendState === 'sending' ? 'Sending…' : 'Review message'}
            </button>
          </form>
        </aside>
      </section>

      <section className="panel whatsapp-history-panel" aria-label="WhatsApp notification history">
        <div className="whatsapp-panel-heading">
          <div>
            <p className="panel-kicker">Delivery log</p>
            <h2>Notification history</h2>
          </div>
          <span className={`sample-tag ${logState === 'ready' ? 'live-tag' : ''}`}>
            {logState === 'ready' ? 'Live' : 'Database'}
          </span>
        </div>
        {logError && (
          <div className="data-notice data-notice-error whatsapp-inline-notice" role="alert">
            <strong>Notification history could not be loaded.</strong><span>{logError}</span>
          </div>
        )}
        <div className="members-table-wrap">
          <table className="members-table whatsapp-history-table">
            <thead>
              <tr>
                <th scope="col">Requested</th>
                <th scope="col">Member</th>
                <th scope="col">Template</th>
                <th scope="col">Status</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td>{formatTimestamp(log.created_at)}</td>
                  <td>
                    <strong className="payment-member-name">{log.member_name}</strong>
                    <small className="payment-member-roll">
                      {log.roll_number || 'Registration request'} · {log.phone_number}
                    </small>
                  </td>
                  <td>{whatsappTemplateLabel(log.template_key)}</td>
                  <td>
                    <span className={`whatsapp-status whatsapp-status-${log.status}`}>
                      {statusLabel(log.status)}
                    </span>
                  </td>
                  <td className="whatsapp-log-detail">
                    {log.error_message || log.provider_message_id || 'No provider response recorded'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {logState === 'loading' && <p className="table-message">Loading notification history…</p>}
        {logState === 'ready' && logs.length === 0 && (
          <p className="table-message">No WhatsApp notifications have been requested yet.</p>
        )}
        {logState === 'error' && (
          <p className="table-message table-message-error">Resolve the database error above to load this history.</p>
        )}
      </section>

      {confirmSend && selectedMember && selectedTemplate && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="member-dialog whatsapp-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="whatsapp-confirm-heading"
          >
            <div className="dialog-heading">
              <div>
                <p className="panel-kicker">Confirm WhatsApp action</p>
                <h2 id="whatsapp-confirm-heading">{selectedTemplate.label}</h2>
              </div>
            </div>
            <p className="whatsapp-confirm-copy">
              This will send a message to {selectedMember.full_name} at {selectedMember.phone_number} if the WhatsApp API is configured. Otherwise, the request will be logged as Pending and no message will be sent.
            </p>
            <div className="dialog-actions">
              <button
                className="secondary-button"
                onClick={() => setConfirmSend(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="primary-button"
                disabled={sendState === 'sending'}
                onClick={sendNotification}
                type="button"
              >
                {sendState === 'sending' ? 'Sending…' : 'Send or queue'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
