import { useEffect, useRef } from 'react'

export default function AmbientBackground() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    const prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let width = 0
    let height = 0
    let rafId = 0
    let particles = []

    function createParticles() {
      const count = Math.min(44, Math.max(20, Math.floor((width * height) / 36000)))
      particles = Array.from({ length: count }, (_, idx) => {
        const isAmber = idx % 5 === 0
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.36,
          vy: (Math.random() - 0.5) * 0.36,
          r: isAmber ? 1.8 + Math.random() * 2.2 : 1.2 + Math.random() * 1.9,
          color: isAmber ? '245, 158, 11' : '20, 184, 166',
          alpha: isAmber ? 0.36 + Math.random() * 0.28 : 0.25 + Math.random() * 0.32,
          phase: Math.random() * Math.PI * 2,
        }
      })
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      createParticles()
    }

    function drawFrame(time) {
      ctx.clearRect(0, 0, width, height)
      const linkDist = 140

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i]
        if (!prefersReduced) {
          p.x += p.vx
          p.y += p.vy
          if (p.x < -12) p.x = width + 12
          if (p.x > width + 12) p.x = -12
          if (p.y < -12) p.y = height + 12
          if (p.y > height + 12) p.y = -12
        }

        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j]
          const dx = p.x - q.x
          const dy = p.y - q.y
          const dist = Math.hypot(dx, dy)
          if (dist < linkDist) {
            const lineAlpha = (1 - dist / linkDist) * 0.14
            ctx.strokeStyle = `rgba(20, 184, 166, ${lineAlpha.toFixed(3)})`
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(p.x, p.y)
            ctx.lineTo(q.x, q.y)
            ctx.stroke()
          }
        }
      }

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i]
        const pulse = prefersReduced ? 1 : 0.78 + Math.sin(time * 0.0018 + p.phase) * 0.22
        const glowRadius = p.r * 5.2

        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowRadius)
        grad.addColorStop(0, `rgba(${p.color}, ${(p.alpha * pulse).toFixed(3)})`)
        grad.addColorStop(1, `rgba(${p.color}, 0)`)
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(p.x, p.y, glowRadius, 0, Math.PI * 2)
        ctx.fill()

        ctx.fillStyle = `rgba(${p.color}, ${Math.min(0.95, p.alpha * 1.45 * pulse).toFixed(3)})`
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame)
      }
    }

    resize()
    drawFrame(0)
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [])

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
