import { useEffect, useRef } from 'react'
import './KineticPolish.css'

export default function KineticPolish() {
  const glowRef = useRef(null)
  const rippleLayerRef = useRef(null)

  useEffect(() => {
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) return undefined

    const canHover =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches

    let targetX = -400
    let targetY = -400
    let currentX = -400
    let currentY = -400
    let visible = false
    let rafId = 0

    function tick() {
      currentX += (targetX - currentX) * 0.14
      currentY += (targetY - currentY) * 0.14
      if (glowRef.current) {
        glowRef.current.style.transform = `translate3d(${currentX.toFixed(1)}px, ${currentY.toFixed(1)}px, 0)`
      }
      rafId = window.requestAnimationFrame(tick)
    }

    function handleMove(event) {
      targetX = event.clientX
      targetY = event.clientY
      if (!visible && glowRef.current) {
        visible = true
        currentX = targetX
        currentY = targetY
        glowRef.current.style.opacity = '1'
      }
    }

    function handleLeave() {
      visible = false
      if (glowRef.current) {
        glowRef.current.style.opacity = '0'
      }
    }

    function handlePointerDown(event) {
      const layer = rippleLayerRef.current
      if (!layer) return
      const ring = document.createElement('span')
      ring.className = 'kinetic-ripple'
      ring.style.left = `${event.clientX}px`
      ring.style.top = `${event.clientY}px`
      layer.appendChild(ring)
      window.setTimeout(() => {
        ring.remove()
      }, 520)
    }

    if (canHover) {
      window.addEventListener('pointermove', handleMove, { passive: true })
      document.addEventListener('mouseleave', handleLeave)
      rafId = window.requestAnimationFrame(tick)
    }
    window.addEventListener('pointerdown', handlePointerDown, { passive: true })

    return () => {
      if (canHover) {
        window.removeEventListener('pointermove', handleMove)
        document.removeEventListener('mouseleave', handleLeave)
        if (rafId) window.cancelAnimationFrame(rafId)
      }
      window.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [])

  return (
    <>
      <div className="kinetic-shimmer-bar" aria-hidden="true" />
      <div className="kinetic-cursor-glow" ref={glowRef} aria-hidden="true" />
      <div className="kinetic-ripple-layer" ref={rippleLayerRef} aria-hidden="true" />
    </>
  )
}
