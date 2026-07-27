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
    // Deliberately not requiring scrollHeight > clientHeight here. A short
    // list can fit the full 600px screen with room to spare -- there's
    // nothing to scroll *yet* -- but the keyboard is about to cover ~40% of
    // that same screen, so the container needs to become scrollable the
    // moment we reserve space for it below, not only get recognized if it
    // already, coincidentally, overflowed beforehand.
    if (/(auto|scroll)/.test(style.overflowY)) {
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
    // Captured once, before any keyboard has ever shown, as the "nothing is
    // covering the screen" reference. A real mobile keyboard shrinks
    // visualViewport.height below this; the Pi kiosk's compositor-overlay
    // keyboard never does, since it isn't part of the DOM at all.
    const baselineHeight = window.visualViewport?.height ?? window.innerHeight

    function reveal() {
      if (!activeField) return
      if (!activeScroller) {
        // No scrollable ancestor found at all -- fall back to the plain
        // browser behavior rather than doing nothing. Every real view in
        // this app has one (drag-scroll containers, modals), so this is
        // just a defensive last resort, not the normal path for either
        // platform.
        activeField.scrollIntoView({ block: 'center', behavior: 'smooth' })
        return
      }
      const currentHeight = window.visualViewport?.height ?? window.innerHeight
      const realResizeHappened = currentHeight < baselineHeight - 40
      // Element.scrollIntoView() centers a field within the page's full
      // *layout* viewport -- iOS in particular never shrinks the layout
      // viewport for an on-screen keyboard, only the much shorter *visual*
      // one, so scrollIntoView had no idea how much of the bottom of the
      // screen was actually covered and centered the field in the middle
      // of the whole page instead, well above the space actually left
      // above the keyboard. Compute the target ourselves against whichever
      // height is really visible: the exact post-resize visualViewport
      // height on a real phone keyboard, or the best-effort guess for the
      // Pi kiosk's compositor-overlay keyboard, which never triggers a
      // resize at all.
      const visibleHeight = realResizeHappened
        ? currentHeight
        : baselineHeight * (1 - FALLBACK_KEYBOARD_RATIO)
      // A real keyboard tells us its exact height once it's finished
      // animating in -- replace the upfront guess reserved at focus time
      // with that real number, rather than leaving a phone permanently
      // reserving a one-size-fits-all 42% guess it never actually needed.
      if (realResizeHappened) {
        activeScroller.style.paddingBottom = `${Math.round(baselineHeight - currentHeight)}px`
      }
      const fieldRect = activeField.getBoundingClientRect()
      const fieldCenter = fieldRect.top + fieldRect.height / 2
      activeScroller.scrollBy({ top: fieldCenter - visibleHeight / 2, behavior: 'smooth' })
    }

    function onFocusIn(e) {
      const field = e.target.closest?.(FIELD_SELECTOR)
      if (!field) return
      activeField = field
      activeScroller = nearestScrollParent(field)
      if (activeScroller) {
        activeScroller.style.paddingBottom = `${Math.round(baselineHeight * FALLBACK_KEYBOARD_RATIO)}px`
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
