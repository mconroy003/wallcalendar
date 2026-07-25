import { useEffect } from 'react'

const FIELD_SELECTOR = 'input, textarea, select'

// The Pi kiosk's on-screen keyboard (squeekboard) draws as a compositor
// overlay on top of the fullscreen kiosk window, not as something that
// resizes the page -- there's no resize event to react to, so we reserve
// this much space at the bottom of the active field's scroll container
// whenever a field is focused, as a best-effort guess at the keyboard's
// height. On the phone PWA, a real soft keyboard *does* resize
// window.visualViewport, which takes priority when it's available.
const FALLBACK_KEYBOARD_RATIO = 0.42

function nearestScrollParent(el) {
  let node = el?.parentElement
  while (node) {
    const style = getComputedStyle(node)
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight) {
      return node
    }
    node = node.parentElement
  }
  return null
}

/**
 * Keeps the field being edited scrolled into view and clear of whichever
 * on-screen keyboard is currently covering the bottom of the screen.
 */
export function useKeyboardAvoidance() {
  useEffect(() => {
    let activeField = null
    let activeScroller = null

    function reveal() {
      activeField?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }

    function onFocusIn(e) {
      const field = e.target.closest?.(FIELD_SELECTOR)
      if (!field) return
      activeField = field
      activeScroller = nearestScrollParent(field)
      if (activeScroller) {
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight
        activeScroller.style.paddingBottom = `${Math.round(viewportHeight * FALLBACK_KEYBOARD_RATIO)}px`
      }
      // Give the on-screen keyboard a moment to animate in before scrolling
      // -- doing it immediately scrolls against the pre-keyboard layout and
      // lands in the wrong spot.
      setTimeout(reveal, 250)
    }

    function onFocusOut(e) {
      const field = e.target.closest?.(FIELD_SELECTOR)
      if (!field || field !== activeField) return
      const scroller = activeScroller
      activeField = null
      activeScroller = null
      // Delay the cleanup so tabbing to the next field in the same panel
      // doesn't flash the reserved space off and back on.
      setTimeout(() => {
        if (scroller && scroller !== nearestScrollParent(document.activeElement)) {
          scroller.style.paddingBottom = ''
        }
      }, 200)
    }

    function onViewportResize() {
      if (activeField) setTimeout(reveal, 50)
    }

    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    window.visualViewport?.addEventListener('resize', onViewportResize)

    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      window.visualViewport?.removeEventListener('resize', onViewportResize)
    }
  }, [])
}
