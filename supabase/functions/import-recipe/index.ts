// Fetch a recipe URL server-side and pull out title/ingredients/instructions
// from its embedded Recipe schema (JSON-LD), the same structured data Google
// and Pinterest read to show recipe cards. Has to run server-side because the
// browser can't fetch arbitrary third-party sites (CORS).
//
// Deploy with:
//   supabase functions deploy import-recipe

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
    const { url } = await req.json()
    if (!url) return json({ error: 'url is required' }, 400)

    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return json({ error: 'That doesn\'t look like a valid URL' }, 400)
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return json({ error: 'Only http/https URLs are supported' }, 400)
    }

    // Any signed-in household member can import -- this doesn't touch the
    // database, it just proxies+parses a page, so we only need to confirm
    // the caller is authenticated (not an open proxy for anonymous callers).
    const authHeader = req.headers.get('Authorization') ?? ''
    const callerClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    )
    const { data: { user } } = await callerClient.auth.getUser()
    if (!user) return json({ error: 'Sign in first' }, 401)

    const pageRes = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; WallCalendarRecipeImport/1.0)',
        'Accept': 'text/html',
      },
      redirect: 'follow',
    })
    if (!pageRes.ok) {
      return json({ error: `Couldn't fetch that page (HTTP ${pageRes.status})` }, 400)
    }
    const html = await pageRes.text()

    const recipe = extractRecipe(html)
    if (!recipe) {
      return json({
        error: "Couldn't find a recipe on that page. Try pasting the ingredients instead.",
      }, 422)
    }

    return json({ recipe: { ...recipe, source_url: parsed.toString() } })
  } catch (err) {
    return json({ error: String(err) }, 500)
  }
})

// Some sites embed already-HTML-escaped text inside their JSON-LD (e.g.
// "350&ordm;"), which JSON.parse leaves as literal entity text since it's
// not HTML-aware. Decode the common ones so they don't leak into the UI.
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  deg: '°', ordm: '°', frac12: '½', frac14: '¼', frac34: '¾',
  ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘',
  rdquo: '”', ldquo: '“', hellip: '…',
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name] ?? m)
}

function extractRecipe(html: string) {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]

  // A page can embed more than one Recipe node -- a "you might also like"
  // widget commonly ships its own JSON-LD, sometimes earlier in the HTML
  // than the actual article. Collect every candidate and prefer whichever
  // one's name matches the page's own title/og:title, instead of just
  // taking the first Recipe block found.
  const candidates: Array<{
    title: string
    image_url: string | null
    servings: string | null
    ingredients: string[]
    instructions: string
  }> = []

  for (const block of blocks) {
    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(block[1].trim())
    } catch {
      continue
    }

    for (const node of flattenNodes(parsedJson)) {
      const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']]
      if (!types.includes('Recipe')) continue

      const ingredients: string[] = (node.recipeIngredient || node.ingredients || [])
        .map((s: unknown) => (typeof s === 'string' ? decodeEntities(s.trim()) : ''))
        .filter(Boolean)

      if (ingredients.length === 0) continue

      candidates.push({
        title: decodeEntities(typeof node.name === 'string' ? node.name : 'Imported recipe'),
        image_url: firstImage(node.image),
        servings: node.recipeYield
          ? decodeEntities(String(Array.isArray(node.recipeYield) ? node.recipeYield[0] : node.recipeYield))
          : null,
        ingredients,
        instructions: decodeEntities(flattenInstructions(node.recipeInstructions)),
      })
    }
  }

  if (candidates.length === 0) return null
  if (candidates.length === 1) return candidates[0]

  const pageTitle = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i)?.[1]
    || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]
    || '').toLowerCase().trim()

  const exact = candidates.find(c => pageTitle && c.title.toLowerCase().trim() === pageTitle)
  if (exact) return exact

  const contained = candidates.find(c => pageTitle && c.title && pageTitle.includes(c.title.toLowerCase().trim()))
  if (contained) return contained

  return candidates[0]
}

// A Recipe node can show up as a bare object, inside an array, or nested in
// an @graph -- normalize all three shapes into a flat list of candidates.
function flattenNodes(parsedJson: any): any[] {
  if (Array.isArray(parsedJson)) return parsedJson.flatMap(flattenNodes)
  if (parsedJson && typeof parsedJson === 'object') {
    if (Array.isArray(parsedJson['@graph'])) return parsedJson['@graph'].flatMap(flattenNodes)
    return [parsedJson]
  }
  return []
}

function firstImage(image: any): string | null {
  if (!image) return null
  if (typeof image === 'string') return image
  if (Array.isArray(image)) return firstImage(image[0])
  if (typeof image === 'object' && typeof image.url === 'string') return image.url
  return null
}

function flattenInstructions(instructions: any): string {
  if (!instructions) return ''
  if (typeof instructions === 'string') return instructions
  if (Array.isArray(instructions)) {
    return instructions
      .map((step: any) => {
        if (typeof step === 'string') return step
        if (typeof step?.text === 'string') return step.text
        if (Array.isArray(step?.itemListElement)) return flattenInstructions(step.itemListElement)
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}
