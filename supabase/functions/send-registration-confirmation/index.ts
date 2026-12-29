import {
  corsHeaders,
  errorResponse,
  HttpError,
  jsonResponse,
} from '../_shared/http.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const E164_PATTERN = /^\+[1-9]\d{7,14}$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function recordOrNull(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}

function displayDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

function fillTemplate(body: string, values: Record<string, string>) {
  const missing = new Set<string>()
  const message = body.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key: string) => {
    const value = values[key.toLowerCase()]
    if (value === undefined) {
      missing.add(key)
      return match
    }
    return value
  })
  if (missing.size > 0) {
    throw new HttpError(422, `This template has unsupported fields: ${[...missing].join(', ')}.`)
  }
  return message
}

async function hashPhone(phone: string) {
  const bytes = new TextEncoder().encode(phone)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

async function updateLog(serviceClient, logId: string, status: string, message: string) {
  const { error } = await serviceClient
    .from('whatsapp_notification_logs')
    .update({
      status,
      error_message: status === 'sent' ? null : message.slice(0, 500),
      ...(status === 'sent' ? { sent_at: new Date().toISOString() } : {}),
    })
    .eq('id', logId)
  if (error) {
    throw new HttpError(500, `The notification result could not be saved: ${error.message}`)
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to request a registration confirmation.' }, 405)
  }

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !serviceRoleKey) {
      throw new HttpError(500, 'Supabase Edge Function secrets are incomplete.')
    }
    if (!request.headers.get('apikey')) {
      throw new HttpError(401, 'A Supabase project API key is required.')
    }

    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      throw new HttpError(400, 'The request body must be valid JSON.')
    }
    if (!isRecord(payload) || typeof payload.inquiryId !== 'string' || !UUID_PATTERN.test(payload.inquiryId)) {
      throw new HttpError(400, 'Choose a valid registration reference.')
    }

    const serviceClient = createClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: inquiry, error: inquiryError } = await serviceClient
      .from('member_inquiries')
      .select('id,lead_type,full_name,phone_number,preferred_plan,preferred_start_date,whatsapp_consent,created_at')
      .eq('id', payload.inquiryId)
      .maybeSingle()
    if (inquiryError) {
      throw new HttpError(500, 'The registration request could not be verified.')
    }
    if (
      !inquiry ||
      inquiry.lead_type !== 'registration' ||
      !inquiry.whatsapp_consent ||
      !inquiry.preferred_start_date ||
      Date.now() - new Date(inquiry.created_at).getTime() > 15 * 60 * 1000
    ) {
      throw new HttpError(404, 'The recent, consented registration request could not be verified.')
    }

    const { data: existingLog, error: existingLogError } = await serviceClient
      .from('whatsapp_notification_logs')
      .select('id,status,error_message')
      .eq('inquiry_id', inquiry.id)
      .eq('template_key', 'registration_confirmation')
      .maybeSingle()
    if (existingLogError) {
      throw new HttpError(500, 'The notification history could not be checked.')
    }
    if (existingLog) {
      return jsonResponse({
        status: existingLog.status,
        notificationId: existingLog.id,
        duplicate: true,
        message: existingLog.error_message || 'A confirmation has already been queued for this registration.',
      })
    }

    const normalizedPhone = inquiry.phone_number.replace(/[().\s-]/g, '')
    if (!E164_PATTERN.test(normalizedPhone)) {
      throw new HttpError(422, 'The registration phone number must include a valid country code.')
    }
    const phoneHash = await hashPhone(normalizedPhone)
    const { data: withinLimit, error: rateError } = await serviceClient
      .rpc('claim_whatsapp_registration_attempt', { p_phone_hash: phoneHash })
    if (rateError) {
      throw new HttpError(500, 'The WhatsApp registration rate limit could not be checked.')
    }
    if (!withinLimit) {
      throw new HttpError(429, 'This number has reached the limit of three WhatsApp registration messages per hour.')
    }

    const { data: template, error: templateError } = await serviceClient
      .from('whatsapp_templates')
      .select('body')
      .eq('template_key', 'registration_confirmation')
      .maybeSingle()
    if (templateError || !template) {
      throw new HttpError(500, 'The registration confirmation template is not configured.')
    }

    const messageBody = fillTemplate(template.body, {
      member_name: inquiry.full_name,
      membership_plan: inquiry.preferred_plan,
      preferred_start_date: displayDate(inquiry.preferred_start_date),
      reference_id: inquiry.id,
    })
    const { data: log, error: logError } = await serviceClient
      .from('whatsapp_notification_logs')
      .insert({
        inquiry_id: inquiry.id,
        member_name: inquiry.full_name,
        phone_number: normalizedPhone,
        template_key: 'registration_confirmation',
        message_body: messageBody,
        status: 'pending',
      })
      .select('id')
      .single()
    if (logError || !log) {
      if (logError?.code === '23505') {
        const { data: duplicateLog } = await serviceClient
          .from('whatsapp_notification_logs')
          .select('id,status,error_message')
          .eq('inquiry_id', inquiry.id)
          .eq('template_key', 'registration_confirmation')
          .maybeSingle()
        if (duplicateLog) {
          return jsonResponse({
            status: duplicateLog.status,
            notificationId: duplicateLog.id,
            duplicate: true,
            message: duplicateLog.error_message || 'A confirmation has already been queued for this registration.',
          })
        }
      }
      throw new HttpError(500, 'The confirmation could not be added to notification history.')
    }

    const accessToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN')
    const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
    const apiVersion = Deno.env.get('WHATSAPP_API_VERSION')
    if (!accessToken || !phoneNumberId || !apiVersion) {
      const message = 'WhatsApp credentials are not configured. No message was sent; this notification remains pending.'
      await updateLog(serviceClient, log.id, 'pending', message)
      return jsonResponse({ status: 'pending', notificationId: log.id, message })
    }
    if (!/^v\d+\.\d+$/.test(apiVersion)) {
      const message = 'WHATSAPP_API_VERSION must look like vXX.X.'
      await updateLog(serviceClient, log.id, 'failed', message)
      return jsonResponse({ status: 'failed', notificationId: log.id, message }, 422)
    }

    let providerResponse: Response
    try {
      providerResponse = await fetch(
        `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: normalizedPhone.slice(1),
            type: 'text',
            text: { body: messageBody },
          }),
        },
      )
    } catch {
      const message = 'The WhatsApp Business API could not be reached.'
      await updateLog(serviceClient, log.id, 'failed', message)
      return jsonResponse({ status: 'failed', notificationId: log.id, message }, 502)
    }

    const responseText = await providerResponse.text()
    let providerData: Record<string, unknown> = {}
    try {
      providerData = responseText ? recordOrNull(JSON.parse(responseText)) ?? {} : {}
    } catch {
      providerData = {}
    }
    const messages = providerData.messages
    const firstMessage = Array.isArray(messages) ? recordOrNull(messages[0]) : null
    const providerMessageId = firstMessage?.id
    if (!providerResponse.ok || typeof providerMessageId !== 'string') {
      const providerError = recordOrNull(providerData.error)
      const message = typeof providerError?.message === 'string'
        ? providerError.message.slice(0, 500)
        : `WhatsApp Business API returned HTTP ${providerResponse.status}.`
      await updateLog(serviceClient, log.id, 'failed', message)
      return jsonResponse({ status: 'failed', notificationId: log.id, message }, 502)
    }

    const { error: sentLogError } = await serviceClient
      .from('whatsapp_notification_logs')
      .update({
        status: 'sent',
        provider_message_id: providerMessageId,
        sent_at: new Date().toISOString(),
        error_message: null,
      })
      .eq('id', log.id)
    if (sentLogError) {
      throw new HttpError(502, 'WhatsApp accepted the message, but the delivery log could not be updated. Do not retry blindly.')
    }

    return jsonResponse({
      status: 'sent',
      notificationId: log.id,
      providerMessageId,
      message: 'WhatsApp accepted the registration confirmation.',
    })
  } catch (error) {
    return errorResponse(error)
  }
})
