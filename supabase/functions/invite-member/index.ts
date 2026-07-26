// Invite a family member to a household.
//
// This has to run server-side: inviting a user requires the service role key,
// which must never be shipped in the frontend bundle.
//
// Deploy with:
//   supabase functions deploy invite-member
//
// The function verifies that the CALLER is an admin of the household before
// inviting anyone, so a leaked anon key can't be used to add people.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors })
  }

  try {
    const { household_id, email, role } = await req.json()

    if (!household_id || !email) {
      return json({ error: 'household_id and email are required' }, 400)
    }
    if (!['admin', 'edit', 'view'].includes(role)) {
      return json({ error: 'role must be admin, edit, or view' }, 400)
    }

    const authHeader = req.headers.get('Authorization') ?? ''

    // Client acting AS the caller, so RLS applies and we can identify them.
    const callerClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    )

    const { data: { user }, error: userError } = await callerClient.auth.getUser()
    if (userError || !user) {
      return json({ error: 'Sign in first' }, 401)
    }

    // Admin client for the privileged work.
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const { data: membership } = await adminClient
      .from('household_members')
      .select('role')
      .eq('household_id', household_id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (membership?.role !== 'admin') {
      return json({ error: 'Only household admins can invite people' }, 403)
    }

    // Invite (or find, if they already have an account).
    let invitedId: string | null = null

    const { data: invited, error: inviteError } =
      await adminClient.auth.admin.inviteUserByEmail(email)

    if (inviteError) {
      const { data: list } = await adminClient.auth.admin.listUsers()
      const existing = list?.users?.find(u => u.email?.toLowerCase() === email.toLowerCase())
      if (!existing) {
        return json({ error: inviteError.message }, 400)
      }
      invitedId = existing.id
    } else {
      invitedId = invited.user.id
    }

    const { error: memberError } = await adminClient
      .from('household_members')
      .upsert({ household_id, user_id: invitedId, role })

    if (memberError) {
      return json({ error: memberError.message }, 400)
    }

    return json({ ok: true, user_id: invitedId })
  } catch (err) {
    return json({ error: String(err) }, 500)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}
