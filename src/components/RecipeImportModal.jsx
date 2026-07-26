import { useState } from 'react'
import { useDragScroll } from '../hooks/useDragScroll'
import { supabase } from '../lib/supabaseClient'

// Handles "- 2 cups flour", "* 2 cups flour", "1. 2 cups flour", plain lines.
function splitIngredients(raw) {
  return raw
    .split('\n')
    .map(line => line.replace(/^[\s*•\-–]+/, '').replace(/^\d+[.)]\s*/, '').trim())
    .filter(Boolean)
}

export default function RecipeImportModal({ onClose, onSave }) {
  const [mode, setMode] = useState('url') // 'url' | 'text'
  const [url, setUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState(null)
  const [preview, setPreview] = useState(false)

  const [title, setTitle] = useState('')
  const [ingredientsText, setIngredientsText] = useState('')
  const [instructions, setInstructions] = useState('')
  const [servings, setServings] = useState('')
  const [sourceUrl, setSourceUrl] = useState(null)
  const [imageUrl, setImageUrl] = useState(null)
  const scrollRef = useDragScroll('y')

  async function runImport() {
    const trimmed = url.trim()
    if (!trimmed) return
    setImporting(true)
    setError(null)
    const { data, error: fnError } = await supabase.functions.invoke('import-recipe', {
      body: { url: trimmed },
    })
    setImporting(false)

    // Supabase raises fnError for non-2xx responses, so the JSON error body
    // (e.g. "couldn't find a recipe on that page") lives in fnError.context,
    // not in `data`.
    if (fnError || !data?.recipe) {
      const message = data?.error || fnError?.context?.error || fnError?.message || "Couldn't import that page."
      setError(message)
      return
    }

    const r = data.recipe
    setTitle(r.title || '')
    setIngredientsText((r.ingredients || []).join('\n'))
    setInstructions(r.instructions || '')
    setServings(r.servings || '')
    setSourceUrl(r.source_url || trimmed)
    setImageUrl(r.image_url || null)
    setPreview(true)
  }

  function save() {
    const ingredients = splitIngredients(ingredientsText)
    if (!title.trim() || ingredients.length === 0) return
    onSave({
      title: title.trim(),
      source_url: sourceUrl,
      image_url: imageUrl,
      servings: servings.trim() || null,
      instructions: instructions.trim() || null,
      ingredients,
    })
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-scroll drag-scroll" ref={scrollRef}>
          <p className="modal-title">Import a recipe</p>

          {!preview && (
            <>
              <div className="who-row">
                <button type="button" className={`who-chip ${mode === 'url' ? 'selected' : ''}`} onClick={() => setMode('url')}>
                  Paste a URL
                </button>
                <button type="button" className={`who-chip ${mode === 'text' ? 'selected' : ''}`} onClick={() => setMode('text')}>
                  Paste text
                </button>
              </div>

              {mode === 'url' ? (
                <>
                  <label className="field-label" htmlFor="recipe-url">Recipe URL</label>
                  <input
                    id="recipe-url" className="field" autoComplete="off"
                    value={url} onChange={e => setUrl(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && runImport()}
                    placeholder="https://..."
                  />
                  {error && (
                    <p className="field-label" style={{ color: 'var(--red)' }}>
                      {error} Try "Paste text" instead.
                    </p>
                  )}
                  <button className="btn primary" style={{ width: '100%' }} onClick={runImport} disabled={importing || !url.trim()}>
                    {importing ? 'Importing…' : 'Import'}
                  </button>
                </>
              ) : (
                <>
                  <label className="field-label" htmlFor="recipe-title-t">Title</label>
                  <input id="recipe-title-t" className="field" autoComplete="off" value={title} onChange={e => setTitle(e.target.value)} />
                  <label className="field-label" htmlFor="recipe-ing-t">Ingredients (one per line)</label>
                  <textarea
                    id="recipe-ing-t" className="field" rows={6}
                    value={ingredientsText} onChange={e => setIngredientsText(e.target.value)}
                    placeholder={'2 cups flour\n1 tsp salt\n1 cup sugar'}
                  />
                  <label className="field-label" htmlFor="recipe-instr-t">Instructions (optional)</label>
                  <textarea id="recipe-instr-t" className="field" rows={4} value={instructions} onChange={e => setInstructions(e.target.value)} />
                  <button className="btn primary" style={{ width: '100%' }} onClick={save} disabled={!title.trim() || !ingredientsText.trim()}>
                    Save recipe
                  </button>
                </>
              )}
            </>
          )}

          {preview && (
            <>
              <p className="field-label">Looks good? Edit anything before saving.</p>
              <label className="field-label" htmlFor="recipe-title-p">Title</label>
              <input id="recipe-title-p" className="field" autoComplete="off" value={title} onChange={e => setTitle(e.target.value)} />
              <label className="field-label" htmlFor="recipe-servings-p">Servings</label>
              <input id="recipe-servings-p" className="field" autoComplete="off" value={servings} onChange={e => setServings(e.target.value)} />
              <label className="field-label" htmlFor="recipe-ing-p">Ingredients (one per line)</label>
              <textarea id="recipe-ing-p" className="field" rows={8} value={ingredientsText} onChange={e => setIngredientsText(e.target.value)} />
              <label className="field-label" htmlFor="recipe-instr-p">Instructions</label>
              <textarea id="recipe-instr-p" className="field" rows={5} value={instructions} onChange={e => setInstructions(e.target.value)} />
              <button className="btn primary" style={{ width: '100%' }} onClick={save} disabled={!title.trim() || !ingredientsText.trim()}>
                Save recipe
              </button>
            </>
          )}
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
