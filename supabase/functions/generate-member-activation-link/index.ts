import {
  corsHeaders,
  errorResponse,
  HttpError,
  jsonResponse,
  requireGymAdmin,
} from '../_shared/http.ts'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function resolveRedirectUrl(rawRedirect: unknown) {
  const configured = Deno.env.get('MEMBER_PORTAL_REDIRECT_URL')?.trim() ?? ''
  if (typeof rawRedirect === 'string' && rawRedirect.trim()) {
    try {
      const parsed = new URL(rawRedirect.trim())
      const isAllowed =
        parsed.protocol === 'https:' ||
        (parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))
      if (isAllowed && parsed.pathname === '/member-login') {
        return `${parsed.origin}/member-login?mode=set-password`
      }
    } catch {
      // fall through
    }
  }
  if (configured) {
    try {
      const base = new URL(configured)
      return `${base.origin}/member-login?mode=set-password`
    } catch {
      return configured
    }
  }
  return ''
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to generate an activation link.' }, 405)
  }

  try {
    const { serviceClient } = await requireGymAdmin(request)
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
    if (!UUID_PATTERN.test(memberId)) {
      throw new HttpError(400, 'Choose a valid member record.')
    }

    const { data: member, error: memberError } = await serviceClient
      .from('members')
      .select('id,full_name,email,phone_number,auth_user_id')
      .eq('id', memberId)
      .maybeSingle()

    if (memberError || !member) {
      throw new HttpError(404, 'Member record could not be found.')
    }
    if (!member.email) {
      throw new HttpError(422, 'Add an email address to this member before generating an activation link.')
    }

    const email = member.email.trim().toLowerCase()
    const redirectTo = resolveRedirectUrl(payload.redirectTo)
    let linkType: 'invite' | 'recovery' = member.auth_user_id ? 'recovery' : 'invite'

    let { data, error } = await serviceClient.auth.admin.generateLink({
      type: linkType,
      email,
      options: redirectTo ? { redirectTo } : undefined,
    })

    // If invite failed because user already exists in auth.users, fall back to recovery link
    if (error && linkType === 'invite') {
      linkType = 'recovery'
      const retry = await serviceClient.auth.admin.generateLink({
        type: 'recovery',
        email,
        options: redirectTo ? { redirectTo } : undefined,
      })
      data = retry.data
      error = retry.error
    }

    if (error || !data?.properties?.action_link) {
      throw new HttpError(
        500,
        error?.message || 'Supabase did not return an activation link.',
      )
    }

    if (!member.auth_user_id && data.user?.id) {
      await serviceClient
        .from('members')
        .update({ auth_user_id: data.user.id })
        .eq('id', member.id)
        .is('auth_user_id', null)
    }

    return jsonResponse({
      ok: true,
      linkType,
      actionLink: data.properties.action_link,
      memberId: member.id,
      memberName: member.full_name,
      email,
      phoneNumber: member.phone_number,
    })
  } catch (error) {
    return errorResponse(error)
  }
})
