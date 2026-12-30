import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, errorResponse, HttpError, jsonResponse } from '../_shared/http.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function buildMessage(eventType: string, data: Record<string, unknown>) {
  const name = escapeHtml(String(data.fullName || data.memberName || 'Member'))
  const plan = escapeHtml(String(data.plan || data.preferredPlan || '—'))
  const amount = data.amount !== undefined ? `₹${Number(data.amount).toLocaleString('en-IN')}` : ''
  const phone = escapeHtml(String(data.phone || ''))
  const roll = data.rollNumber ? `#${escapeHtml(String(data.rollNumber))}` : ''
  const method = escapeHtml(String(data.method || 'UPI').toUpperCase())

  if (eventType === 'new_join_cash') {
    return (
      `🆕 <b>New Cash Join Request</b>\n` +
      `Member: <b>${name}</b>\n` +
      `Plan: ${plan}\n` +
      (phone ? `Phone: ${phone}\n` : '') +
      `Action: Review in Admin → Inquiries`
    )
  }

  if (eventType === 'new_join_upi_claim') {
    return (
      `📲 <b>New UPI UTR Claim</b>\n` +
      `Member: <b>${name}</b>\n` +
      `Plan: ${plan} · ${amount}\n` +
      `UTR: <code>${escapeHtml(String(data.transactionId || '—'))}</code>\n` +
      `Action: Verify credit in Admin → Settings`
    )
  }

  if (eventType === 'payment_received') {
    return (
      `💰 <b>Payment Received (${method})</b>\n` +
      `Member: <b>${name}</b> ${roll}\n` +
      `Plan: ${plan}\n` +
      `Amount: <b>${amount}</b>` +
      (data.receiptNumber ? `\nReceipt: <code>${escapeHtml(String(data.receiptNumber))}</code>` : '')
    )
  }

  if (eventType === 'member_renewal') {
    return (
      `🔄 <b>Membership Renewed (${method})</b>\n` +
      `Member: <b>${name}</b> ${roll}\n` +
      `New Plan: ${plan} · <b>${amount}</b>`
    )
  }

  if (eventType === 'test_alert') {
    return (
      `✅ <b>GYM Management Telegram Bot Connected!</b>\n` +
      `Owner alerts are active — you'll get instant pings for new joins & payments. 💪`
    )
  }

  return `🏋️ <b>Gym Alert</b>\n${escapeHtml(String(data.message || eventType))}`
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST for Telegram alerts.' }, 405)
  }

  try {
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')?.trim() ?? ''
    const chatId = Deno.env.get('TELEGRAM_CHAT_ID')?.trim() ?? ''
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      throw new HttpError(400, 'Invalid JSON body.')
    }
    if (!isRecord(payload)) {
      throw new HttpError(400, 'Body must be a JSON object.')
    }

    const eventType = String(payload.eventType || 'custom').trim()
    const eventData = isRecord(payload.data) ? payload.data : {}
    const serviceClient = supabaseUrl && serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null

    if (!botToken || !chatId) {
      if (serviceClient) {
        await serviceClient.from('free_notification_logs').insert({
          channel: 'telegram',
          event_type: eventType,
          recipient: 'owner',
          status: 'skipped',
          detail: 'TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured yet.',
        })
      }
      return jsonResponse({
        ok: false,
        skipped: true,
        message: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Supabase Edge Function secrets.',
      })
    }

    const text = buildMessage(eventType, eventData)
    const tgResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    })
    const tgBody = await tgResponse.json().catch(() => ({}))
    const sent = tgResponse.ok && Boolean(tgBody?.ok)

    if (serviceClient) {
      await serviceClient.from('free_notification_logs').insert({
        channel: 'telegram',
        event_type: eventType,
        recipient: 'owner',
        status: sent ? 'sent' : 'failed',
        detail: sent ? 'Delivered' : String(tgBody?.description || `HTTP ${tgResponse.status}`).slice(0, 400),
      })
    }

    if (!sent) {
      throw new HttpError(502, String(tgBody?.description || 'Telegram API rejected the message.'))
    }

    return jsonResponse({ ok: true, sent: true })
  } catch (error) {
    return errorResponse(error)
  }
})
