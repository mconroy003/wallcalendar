// Add an item to the household's grocery list from a plain HTTP call --
// built for a Siri Shortcut (triggered by voice, e.g. on a HomePod) rather
// than the app itself, so there's no signed-in user session to check.
// A shared secret takes the place of a login.
//
// Deploy with (note --no-verify-jwt: the caller has no Supabase auth token
// at all, just our own secret, checked in the function body below):
//   supabase functions deploy add-grocery-item --no-verify-jwt
//
// Set the secret once (get the value from whoever set this up):
//   supabase secrets set SHORTCUTS_SECRET=<long random string>
//
// Expects a POST body of: { "text": "milk", "secret": "..." }

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { guessGroceryCategory } from './groceryCategories.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Only one household uses this deployment -- not a secret, just not worth
// a config table entry for a single fixed value.
const HOUSEHOLD_ID = '14203f40-8dcc-4055-83c3-41a496bad120'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors })
  }

  try {
    const { text, secret } = await req.json()

    if (secret !== Deno.env.get('SHORTCUTS_SECRET')) {
      return json({ error: 'Invalid secret' }, 401)
    }
    if (!text || typeof text !== 'string' || !text.trim()) {
      return json({ error: 'text is required' }, 400)
    }

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const { data: list, error: listError } = await admin
      .from('lists')
      .select('id')
      .eq('household_id', HOUSEHOLD_ID)
      .eq('kind', 'grocery')
      .limit(1)
      .maybeSingle()

    if (listError || !list) {
      return json({ error: 'No grocery list found for this household' }, 404)
    }

    const clean = text.trim()
    const { error: insertError } = await admin.from('list_items').insert({
      list_id: list.id,
      text: clean,
      done: false,
      category: guessGroceryCategory(clean),
    })

    if (insertError) {
      return json({ error: insertError.message }, 400)
    }

    return json({ ok: true })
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
