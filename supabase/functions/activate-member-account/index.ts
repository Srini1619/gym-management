import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, errorResponse, HttpError, jsonResponse } from '../_shared/http.ts'

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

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
      // fall through to configured redirect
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
    return jsonResponse({ error: 'Use POST to request member verification.' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new HttpError(500, 'Supabase Edge Function secrets are incomplete.')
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

    const email = String(payload.email ?? '').trim().toLowerCase()
    if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      throw new HttpError(400, 'Enter a valid email address registered with the gym.')
    }

    const redirectTo = resolveRedirectUrl(payload.redirectTo)
    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Non-enumerating generic response for privacy
    const genericMessage =
      'If this email is registered with our gym, we sent a verification link. Open it to create your password.'

    const { data: member, error: memberError } = await serviceClient
      .from('members')
      .select('id,email,auth_user_id')
      .ilike('email', email)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (memberError) {
      throw new HttpError(500, 'Could not verify membership record.')
    }
    if (!member) {
      return jsonResponse({ ok: true, message: genericMessage })
    }

    if (!member.auth_user_id) {
      const { data: inviteData, error: inviteError } =
        await serviceClient.auth.admin.inviteUserByEmail(email, {
          redirectTo: redirectTo || undefined,
        })

      if (inviteError) {
        // User may already exist in auth.users without being linked yet; try password reset email instead
        const publicClient = createClient(supabaseUrl, anonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
        await publicClient.auth.resetPasswordForEmail(email, {
          redirectTo: redirectTo || undefined,
        })
        return jsonResponse({ ok: true, message: genericMessage })
      }

      if (inviteData?.user?.id) {
        await serviceClient
          .from('members')
          .update({ auth_user_id: inviteData.user.id })
          .eq('id', member.id)
          .is('auth_user_id', null)
      }
      return jsonResponse({ ok: true, message: genericMessage })
    }

    // Already linked member -> send password reset / verification link
    const publicClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { error: resetError } = await publicClient.auth.resetPasswordForEmail(email, {
      redirectTo: redirectTo || undefined,
    })
    if (resetError) {
      console.error('resetPasswordForEmail failed:', resetError.message)
      throw new HttpError(429, 'Verification email could not be sent right now. Wait a minute and try again.')
    }

    return jsonResponse({ ok: true, message: genericMessage })
  } catch (error) {
    return errorResponse(error)
  }
})
