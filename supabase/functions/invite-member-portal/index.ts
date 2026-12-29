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

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST for member invitations.' }, 405)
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
    if (!UUID_PATTERN.test(memberId)) {
      throw new HttpError(400, 'Choose a valid member record.')
    }

    const redirectTo = Deno.env.get('MEMBER_PORTAL_REDIRECT_URL')
    if (!redirectTo) {
      throw new HttpError(503, 'Set MEMBER_PORTAL_REDIRECT_URL before sending member invitations.')
    }

    const { data: member, error: memberError } = await serviceClient
      .from('members')
      .select('id,full_name,email,auth_user_id')
      .eq('id', memberId)
      .maybeSingle()
    if (memberError) {
      throw new HttpError(500, 'The member record could not be loaded.')
    }
    if (!member) {
      throw new HttpError(404, 'The member no longer exists.')
    }
    if (!member.email) {
      throw new HttpError(422, 'Add an email address to this member before sending an invitation.')
    }
    if (member.auth_user_id) {
      throw new HttpError(409, 'This member already has a portal account.')
    }

    const { data: invitation, error: invitationError } =
      await serviceClient.auth.admin.inviteUserByEmail(member.email, { redirectTo })
    if (invitationError) {
      throw new HttpError(422, `Supabase could not invite this email: ${invitationError.message}`)
    }
    if (!invitation.user) {
      throw new HttpError(500, 'Supabase did not return the invited user account.')
    }

    const { data: linkedMember, error: linkError } = await serviceClient
      .from('members')
      .update({ auth_user_id: invitation.user.id })
      .eq('id', member.id)
      .is('auth_user_id', null)
      .select('id')
      .maybeSingle()
    if (linkError || !linkedMember) {
      const { error: cleanupError } = await serviceClient.auth.admin.deleteUser(invitation.user.id)
      if (cleanupError) {
        throw new HttpError(
          500,
          `The invitation was sent but the member could not be linked. Remove the unused invited account in Supabase Auth: ${cleanupError.message}`,
        )
      }
      throw new HttpError(
        409,
        linkError
          ? `The invited account could not be linked: ${linkError.message}`
          : 'The member was linked to another portal account before this invitation completed.',
      )
    }

    return jsonResponse({
      success: true,
      status: 'invited',
      memberId: member.id,
      email: member.email,
      invitedBy: user.id,
      message: `Invitation sent to ${member.email}.`,
    })
  } catch (error) {
    return errorResponse(error)
  }
})
