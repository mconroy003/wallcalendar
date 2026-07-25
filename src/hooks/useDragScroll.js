import { useEffect, useRef } from 'react'

const DRAG_THRESHOLD = 4

/**
 * Click-and-drag scrolling for overflow:auto containers.
 *
 * The wall kiosk's touchscreen HID controller reports itself as a plain
 * mouse, not a touch device, so the browser never gets real pan gestures
 * here -- these containers would otherwise only be scrollable by dragging
 * the scrollbar thumb. Real touch and pen input already scroll natively via
 * the browser and are left alone.
 *
 * axis: 'y' (default), 'x', or 'both'.
 */
export function useDragScroll(axis = 'y') {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    let dragging = false
    let dragged = false
    let startX = 0
    let startY = 0
    let startLeft = 0
    let startTop = 0

    function onPointerDown(e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      // Drag-scroll containers can nest (e.g. the time-picker columns inside
      // the modal's own scroll area). Without this, a pointerdown bubbles up
      // through every ancestor's listener too, and whichever one is
      // outermost always wins the pointer capture race below -- stopping it
      // here means the innermost container under the finger/cursor is the
      // one that actually claims the drag.
      e.stopPropagation()
      dragging = true
      dragged = false
      startX = e.clientX
      startY = e.clientY
      startLeft = el.scrollLeft
      startTop = el.scrollTop
      // Pointer capture is deliberately NOT taken here. Capturing on every
      // press -- even a plain tap -- makes Chromium retarget the resulting
      // "click" event to the capturing element instead of whatever was
      // actually under the pointer, so buttons/checkboxes/inputs inside a
      // drag-scroll container would silently stop responding to taps. It's
      // only taken once a real drag is confirmed, below.
    }

    function onPointerMove(e) {
      if (!dragging) return
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (!dragged && (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD)) {
        dragged = true
        el.classList.add('drag-scroll-active')
        el.setPointerCapture(e.pointerId)
      }
      if (dragged) {
        if (axis !== 'x') el.scrollTop = startTop - dy
        if (axis !== 'y') el.scrollLeft = startLeft - dx
      }
    }

    // A drag that scrolled the container shouldn't also register as a tap
    // on whatever ends up under the pointer (an event chip, a list row...),
    // so swallow the click the browser fires right after pointerup.
    function suppressNextClick() {
      const swallow = (e) => {
        e.preventDefault()
        e.stopPropagation()
      }
      el.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 0)
    }

    function onPointerUp(e) {
      if (!dragging) return
      dragging = false
      el.classList.remove('drag-scroll-active')
      if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId)
      if (dragged) suppressNextClick()
      dragged = false
    }

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerUp)

    return () => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerUp)
    }
  }, [axis])

  return ref
}
