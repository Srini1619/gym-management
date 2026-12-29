import {
  corsHeaders,
  errorResponse,
  HttpError,
  jsonResponse,
  requireGymAdmin,
} from '../_shared/http.ts'

const TEMPLATE_KEYS = new Set([
  'welcome',
  'registration_confirmation',
  'expiry_7_day',
  'expiry_1_day',
  'expired',
  'payment_confirmation',
])
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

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

function currency(value: number) {
  return new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
    style: 'currency',
  }).format(value)
}

function fillTemplate(body: string, values: Record<string, string | undefined>) {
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

async function setLogFailure(serviceClient, logId: string, message: string) {
  const { error } = await serviceClient
    .from('whatsapp_notification_logs')
    .update({ status: 'failed', error_message: message.slice(0, 500) })
    .eq('id', logId)
  return error
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to send a WhatsApp notification.' }, 405)
  }

  try {
    const { serviceClient, user } = await requireGymAdmin(request)
    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      throw new HttpError(400, 'The request body must be valid JSON.')
    }
    if (!isRecord(payload)) {
      throw new HttpError(400, 'The request body must be a JSON object.')
    }

    const memberId = typeof payload.memberId === 'string' ? payload.memberId : ''
    const templateKey = typeof payload.templateKey === 'string' ? payload.templateKey : ''
    const paymentId = typeof payload.paymentId === 'string' ? payload.paymentId : ''
    const inquiryId = typeof payload.inquiryId === 'string' ? payload.inquiryId : ''
    if (!UUID_PATTERN.test(memberId) || !TEMPLATE_KEYS.has(templateKey)) {
      throw new HttpError(400, 'Choose a valid member and message template.')
    }
    if (
      (payload.inquiryId !== undefined &&
        (!UUID_PATTERN.test(inquiryId) || templateKey !== 'welcome')) ||
      (templateKey === 'welcome' && inquiryId && !UUID_PATTERN.test(inquiryId))
    ) {
      throw new HttpError(400, 'Choose a valid registration request for the welcome message.')
    }
    if (templateKey === 'payment_confirmation' && !UUID_PATTERN.test(paymentId)) {
      throw new HttpError(400, 'Choose a recorded payment for a payment confirmation.')
    }

    const [memberResult, templateResult] = await Promise.all([
      serviceClient
        .from('members')
        .select('id,full_name,roll_number,phone_number,membership_plan,membership_start_date,membership_end_date,membership_fees')
        .eq('id', memberId)
        .maybeSingle(),
      serviceClient
        .from('whatsapp_templates')
        .select('template_key,body')
        .eq('template_key', templateKey)
        .maybeSingle(),
    ])
    if (memberResult.error || templateResult.error) {
      throw new HttpError(500, 'The member or message template could not be loaded.')
    }
    const member = memberResult.data
    const template = templateResult.data
    if (!member) {
      throw new HttpError(404, 'The member no longer exists.')
    }
    if (!template) {
      throw new HttpError(404, 'The selected message template has not been configured.')
    }

    if (inquiryId) {
      const { data: inquiry, error: inquiryError } = await serviceClient
        .from('member_inquiries')
        .select('id,lead_type,linked_member_id')
        .eq('id', inquiryId)
        .maybeSingle()
      if (inquiryError || !inquiry || inquiry.lead_type !== 'registration' ||
        (inquiry.linked_member_id && inquiry.linked_member_id !== member.id)) {
        throw new HttpError(404, 'The registration request could not be matched to this member.')
      }

      const { data: existingLog, error: existingLogError } = await serviceClient
        .from('whatsapp_notification_logs')
        .select('id,status,error_message')
        .eq('inquiry_id', inquiryId)
        .eq('template_key', templateKey)
        .maybeSingle()
      if (existingLogError) {
        throw new HttpError(500, 'The notification history could not be checked.')
      }
      if (existingLog) {
        return jsonResponse({
          status: existingLog.status,
          notificationId: existingLog.id,
          duplicate: true,
          message: existingLog.error_message || 'This registration welcome message was already requested.',
        })
      }
    }

    let payment: { receipt_number: string; amount: number; payment_date: string } | null = null
    if (templateKey === 'payment_confirmation') {
      const { data, error } = await serviceClient
        .from('payments')
        .select('id,receipt_number,amount,payment_date')
        .eq('id', paymentId)
        .eq('member_id', member.id)
        .maybeSingle()
      if (error) {
        throw new HttpError(500, 'The selected payment could not be loaded.')
      }
      if (!data) {
        throw new HttpError(404, 'The selected payment does not belong to this member.')
      }
      payment = {
        receipt_number: data.receipt_number,
        amount: Number(data.amount),
        payment_date: data.payment_date,
      }
    }

    const values = {
      member_name: member.full_name,
      roll_number: member.roll_number,
      reference_id: String(member.roll_number),
      membership_plan: member.membership_plan,
      membership_start_date: displayDate(member.membership_start_date),
      membership_end_date: displayDate(member.membership_end_date),
      preferred_start_date: displayDate(member.membership_start_date),
      membership_fees: currency(Number(member.membership_fees)),
      amount: payment ? currency(Number(payment.amount)) : undefined,
      receipt_number: payment?.receipt_number,
      payment_date: payment ? displayDate(payment.payment_date) : undefined,
    }
    const messageBody = fillTemplate(template.body, values)
    const digitsOnlyPhone = member.phone_number.replace(/\D/g, '')
    if (digitsOnlyPhone.length < 8 || digitsOnlyPhone.length > 15) {
      throw new HttpError(422, 'The member phone number must include a country code and 8–15 digits.')
    }

    const { data: log, error: logError } = await serviceClient
      .from('whatsapp_notification_logs')
      .insert({
        inquiry_id: inquiryId || null,
        member_id: member.id,
        member_name: member.full_name,
        roll_number: member.roll_number,
        phone_number: member.phone_number,
        template_key: templateKey,
        message_body: messageBody,
        status: 'pending',
        requested_by: user.id,
      })
      .select('id')
      .single()
    if (logError || !log) {
      throw new HttpError(500, 'The notification could not be added to the history log.')
    }

    const accessToken = Deno.env.get('WHATSAPP_ACCESS_TOKEN')
    const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
    const apiVersion = Deno.env.get('WHATSAPP_API_VERSION')
    if (!accessToken || !phoneNumberId || !apiVersion) {
      const pendingMessage = 'WhatsApp credentials are not configured. No message was sent; this notification remains pending.'
      const { error: pendingLogError } = await serviceClient
        .from('whatsapp_notification_logs')
        .update({ error_message: pendingMessage })
        .eq('id', log.id)
      if (pendingLogError) {
        throw new HttpError(500, `${pendingMessage} The pending log could not be updated: ${pendingLogError.message}`)
      }
      return jsonResponse({
        status: 'pending',
        notificationId: log.id,
        message: pendingMessage,
      })
    }
    if (!/^v\d+\.\d+$/.test(apiVersion)) {
      const failure = 'WHATSAPP_API_VERSION must look like vXX.X.'
      const updateError = await setLogFailure(serviceClient, log.id, failure)
      if (updateError) {
        throw new HttpError(500, `${failure} The pending log could not be updated: ${updateError.message}`)
      }
      return jsonResponse({ status: 'failed', notificationId: log.id, message: failure }, 422)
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
            to: digitsOnlyPhone,
            type: 'text',
            text: { body: messageBody },
          }),
        },
      )
    } catch {
      const failure = 'The WhatsApp Business API could not be reached.'
      const updateError = await setLogFailure(serviceClient, log.id, failure)
      if (updateError) {
        throw new HttpError(502, `${failure} The log could not be updated: ${updateError.message}`)
      }
      return jsonResponse({ status: 'failed', notificationId: log.id, message: failure }, 502)
    }

    const responseText = await providerResponse.text()
    let providerData: Record<string, unknown> = {}
    try {
      providerData = responseText ? recordOrNull(JSON.parse(responseText)) ?? {} : {}
    } catch {
      providerData = {}
    }
    const responseMessages = providerData.messages
    const firstMessage = Array.isArray(responseMessages)
      ? recordOrNull(responseMessages[0])
      : null
    const providerMessageId = firstMessage?.id
    if (!providerResponse.ok || typeof providerMessageId !== 'string') {
      const providerError = recordOrNull(providerData.error)
      const failure = typeof providerError?.message === 'string'
        ? providerError.message.slice(0, 500)
        : `WhatsApp Business API returned HTTP ${providerResponse.status}.`
      const updateError = await setLogFailure(serviceClient, log.id, failure)
      if (updateError) {
        throw new HttpError(502, `The WhatsApp API rejected the message and the log could not be updated: ${updateError.message}`)
      }
      return jsonResponse({ status: 'failed', notificationId: log.id, message: failure }, 502)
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
      throw new HttpError(
        502,
        `WhatsApp accepted the message, but its log could not be updated. Check the provider before retrying: ${sentLogError.message}`,
      )
    }

    return jsonResponse({
      status: 'sent',
      notificationId: log.id,
      providerMessageId,
      message: 'WhatsApp accepted the message.',
    })
  } catch (error) {
    return errorResponse(error)
  }
})
