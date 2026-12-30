import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, errorResponse, HttpError, jsonResponse } from '../_shared/http.ts'

const E164_PATTERN = /^\+[1-9]\d{7,14}$/
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceRoleKey) {
    throw new HttpError(500, 'Supabase Edge Function secrets are incomplete.')
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

async function getAuthenticatedUser(request: Request) {
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    throw new HttpError(401, 'Sign in before paying member dues.')
  }
  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!url || !anonKey) {
    throw new HttpError(500, 'Supabase Edge Function secrets are incomplete.')
  }
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const token = authorization.slice('Bearer '.length)
  const { data, error } = await userClient.auth.getUser(token)
  if (error || !data.user) {
    throw new HttpError(401, 'Your session could not be verified.')
  }
  const { data: isAdmin } = await userClient.rpc('is_gym_admin')
  return { user: data.user, isAdmin: Boolean(isAdmin) }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to create a Razorpay order.' }, 405)
  }

  try {
    const keyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() ?? ''
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() ?? ''
    if (!keyId || !keySecret) {
      throw new HttpError(
        503,
        'Razorpay is not configured on the server yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET secrets.',
      )
    }

    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      throw new HttpError(400, 'The request body must be valid JSON.')
    }
    if (!isRecord(payload)) {
      throw new HttpError(400, 'The request body must be a JSON object.')
    }

    const orderType =
      payload.orderType === 'member_dues'
        ? 'member_dues'
        : payload.orderType === 'renewal'
          ? 'renewal'
          : 'join'
    const serviceClient = getServiceClient()

    let orderInsert: Record<string, unknown>
    let amountRupees = 0
    let customerName = ''
    let customerEmail = ''
    let customerPhone = ''
    let receiptTag = ''
    let notes: Record<string, string> = {}

    if (orderType === 'join') {
      const fullName = String(payload.fullName ?? '').trim()
      const phoneNumber = String(payload.phoneNumber ?? '').trim()
      const email = String(payload.email ?? '').trim()
      const emergencyContact = String(payload.emergencyContact ?? '').trim()
      const preferredPlan = String(payload.preferredPlan ?? '').trim()
      const preferredStartDate = String(payload.preferredStartDate ?? '').trim()
      const message = String(payload.message ?? '').trim()

      if (fullName.length < 2 || fullName.length > 120) {
        throw new HttpError(400, 'Enter a name between 2 and 120 characters.')
      }
      if (!E164_PATTERN.test(phoneNumber)) {
        throw new HttpError(400, 'Enter a valid WhatsApp phone number with country code.')
      }
      if (email && !EMAIL_PATTERN.test(email)) {
        throw new HttpError(400, 'Enter a valid email address.')
      }
      if (emergencyContact && !E164_PATTERN.test(emergencyContact)) {
        throw new HttpError(400, 'Enter a valid emergency contact with country code.')
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(preferredStartDate)) {
        throw new HttpError(400, 'Choose a valid preferred start date.')
      }

      const { data: plan, error: planError } = await serviceClient
        .from('membership_plans')
        .select('name,price,duration_months')
        .eq('name', preferredPlan)
        .maybeSingle()
      if (planError || !plan || Number(plan.price) <= 0) {
        throw new HttpError(400, 'Choose a membership plan with a payable price.')
      }

      amountRupees = Number(plan.price)
      customerName = fullName
      customerEmail = email
      customerPhone = phoneNumber
      receiptTag = `join_${Date.now()}`
      notes = { order_type: 'join', plan: plan.name, phone: phoneNumber }

      orderInsert = {
        order_type: 'join',
        full_name: fullName,
        phone_number: phoneNumber,
        email: email || null,
        emergency_contact: emergencyContact || null,
        preferred_plan: plan.name,
        duration_months: plan.duration_months,
        preferred_start_date: preferredStartDate,
        amount: amountRupees,
        message: message ? message.slice(0, 2000) : null,
      }
    } else if (orderType === 'renewal') {
      const memberId = typeof payload.memberId === 'string' ? payload.memberId : ''
      const planName = String(payload.planName ?? '').trim()
      if (!UUID_PATTERN.test(memberId)) {
        throw new HttpError(400, 'Invalid renewal link.')
      }

      const [{ data: member, error: memberError }, { data: plan, error: planError }] =
        await Promise.all([
          serviceClient
            .from('members')
            .select('id,roll_number,full_name,phone_number,email')
            .eq('id', memberId)
            .maybeSingle(),
          serviceClient
            .from('membership_plans')
            .select('name,price,duration_months')
            .eq('name', planName)
            .maybeSingle(),
        ])
      if (memberError || !member) {
        throw new HttpError(404, 'Member record could not be found.')
      }
      if (planError || !plan || Number(plan.price) <= 0) {
        throw new HttpError(400, 'Choose a valid membership plan with a payable price.')
      }

      amountRupees = Number(plan.price)
      customerName = member.full_name
      customerEmail = member.email ?? ''
      customerPhone = member.phone_number
      receiptTag = `ren_${member.roll_number}_${Date.now()}`.slice(0, 40)
      notes = {
        order_type: 'renewal',
        member_id: member.id,
        plan: plan.name,
      }

      orderInsert = {
        order_type: 'renewal',
        member_id: member.id,
        full_name: member.full_name,
        phone_number: member.phone_number,
        email: member.email || null,
        preferred_plan: plan.name,
        duration_months: plan.duration_months,
        amount: amountRupees,
      }
    } else {
      const { user, isAdmin } = await getAuthenticatedUser(request)
      const memberId = typeof payload.memberId === 'string' ? payload.memberId : ''
      if (!UUID_PATTERN.test(memberId)) {
        throw new HttpError(400, 'Choose a valid member record.')
      }

      const { data: member, error: memberError } = await serviceClient
        .from('members')
        .select('id,roll_number,full_name,phone_number,email,auth_user_id,membership_plan,membership_start_date,membership_end_date,membership_fees,payment_status')
        .eq('id', memberId)
        .maybeSingle()
      if (memberError || !member) {
        throw new HttpError(404, 'Member record could not be found.')
      }
      if (!isAdmin && member.auth_user_id !== user.id) {
        throw new HttpError(403, 'You can only pay dues for your own membership.')
      }

      const { data: existingPayments, error: paymentsError } = await serviceClient
        .from('payments')
        .select('amount')
        .eq('member_id', member.id)
        .eq('membership_plan', member.membership_plan)
        .eq('membership_start_date', member.membership_start_date)
        .eq('membership_end_date', member.membership_end_date)
      if (paymentsError) {
        throw new HttpError(500, 'Existing payments could not be verified.')
      }

      const totalPaid = (existingPayments ?? []).reduce(
        (sum, row) => sum + Number(row.amount || 0),
        0,
      )
      const balanceDue = Math.max(Number(member.membership_fees) - totalPaid, 0)
      if (balanceDue <= 0 || (member.payment_status === 'paid' && totalPaid === 0)) {
        throw new HttpError(400, 'This member has no outstanding balance.')
      }

      const requestedAmount = payload.amount !== undefined ? Number(payload.amount) : balanceDue
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
        throw new HttpError(400, 'Enter a valid payment amount.')
      }
      if (Math.round(requestedAmount * 100) > Math.round(balanceDue * 100)) {
        throw new HttpError(400, 'Payment amount cannot exceed the outstanding balance.')
      }

      amountRupees = Number(requestedAmount.toFixed(2))
      customerName = member.full_name
      customerEmail = member.email ?? ''
      customerPhone = member.phone_number
      receiptTag = `due_${member.roll_number}_${Date.now()}`.slice(0, 40)
      notes = {
        order_type: 'member_dues',
        member_id: member.id,
        roll_number: String(member.roll_number),
      }

      orderInsert = {
        order_type: 'member_dues',
        member_id: member.id,
        full_name: member.full_name,
        phone_number: member.phone_number,
        email: member.email || null,
        preferred_plan: member.membership_plan,
        amount: amountRupees,
      }
    }

    const amountPaise = Math.round(amountRupees * 100)
    const authHeader = `Basic ${btoa(`${keyId}:${keySecret}`)}`
    const razorpayResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: receiptTag,
        notes,
      }),
    })

    const razorpayBody = await razorpayResponse.json().catch(() => null)
    if (!razorpayResponse.ok || !razorpayBody?.id) {
      const errorMessage = razorpayBody?.error?.description || 'Razorpay could not create the payment order.'
      throw new HttpError(502, errorMessage)
    }

    const { error: insertError } = await serviceClient
      .from('razorpay_payment_orders')
      .insert({
        ...orderInsert,
        razorpay_order_id: razorpayBody.id,
        status: 'created',
      })
    if (insertError) {
      throw new HttpError(500, 'The payment order could not be saved.')
    }

    return jsonResponse({
      orderId: razorpayBody.id,
      amount: amountPaise,
      amountRupees,
      currency: 'INR',
      keyId,
      customer: {
        name: customerName,
        email: customerEmail,
        contact: customerPhone,
      },
    })
  } catch (error) {
    return errorResponse(error)
  }
})
