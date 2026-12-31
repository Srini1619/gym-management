import { useEffect, useRef } from 'react'
import { SCENE_RENDERERS } from './bgScenes'

export default function AmbientBackground({ mode = 'waves' }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    if (mode === 'off') {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      return undefined
    }

    const renderer = SCENE_RENDERERS[mode] ?? SCENE_RENDERERS.waves
    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let width = 0
    let height = 0
    let rafId = 0

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    function drawFrame(nowMs) {
      const t = nowMs * 0.001
      ctx.clearRect(0, 0, width, height)
      renderer(ctx, width, height, t)
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame)
      }
    }

    resize()
    drawFrame(prefersReduced ? 2500 : performance.now())
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [mode])

  return (
    <canvas
      aria-hidden="true"
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  )
}
