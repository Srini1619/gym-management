import { useEffect, useRef } from 'react'

function drawPulseWaves(ctx, width, height, t) {
  const waveConfigs = [
    { yRatio: 0.34, amp: 34, freq: 0.0042, speed: 1.15, color: '20, 184, 166', alpha: 0.38, width: 2.2 },
    { yRatio: 0.52, amp: 46, freq: 0.0034, speed: -0.9, color: '245, 158, 11', alpha: 0.34, width: 2 },
    { yRatio: 0.68, amp: 30, freq: 0.0052, speed: 1.45, color: '94, 234, 212', alpha: 0.28, width: 1.8 },
    { yRatio: 0.82, amp: 24, freq: 0.0039, speed: -1.25, color: '13, 148, 136', alpha: 0.26, width: 1.6 },
  ]

  const cometX = ((t * 170) % (width + 240)) - 120

  for (let w = 0; w < waveConfigs.length; w += 1) {
    const cfg = waveConfigs[w]
    const baseY = height * cfg.yRatio
    const step = 12

    ctx.beginPath()
    for (let x = 0; x <= width + step; x += step) {
      const main = Math.sin(x * cfg.freq + t * cfg.speed + w * 1.4) * cfg.amp
      const ripple = Math.sin(x * cfg.freq * 2.4 - t * cfg.speed * 1.6) * (cfg.amp * 0.28)
      let spike = 0
      if (w <= 1) {
        const d = (x - cometX + w * 180) / 55
        if (Math.abs(d) < 3.2) {
          spike = Math.sin(d * 3.2) * Math.exp(-d * d * 0.8) * (w === 0 ? 44 : -32)
        }
      }
      const y = baseY + main + ripple + spike
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }

    ctx.strokeStyle = `rgba(${cfg.color}, ${cfg.alpha})`
    ctx.lineWidth = cfg.width
    ctx.shadowColor = `rgba(${cfg.color}, 0.65)`
    ctx.shadowBlur = 14
    ctx.stroke()

    ctx.lineTo(width + step, height)
    ctx.lineTo(0, height)
    ctx.closePath()
    const fill = ctx.createLinearGradient(0, baseY - cfg.amp, 0, Math.min(height, baseY + 190))
    fill.addColorStop(0, `rgba(${cfg.color}, ${(cfg.alpha * 0.22).toFixed(3)})`)
    fill.addColorStop(1, `rgba(${cfg.color}, 0)`)
    ctx.shadowBlur = 0
    ctx.fillStyle = fill
    ctx.fill()
  }

  for (let i = 0; i < 16; i += 1) {
    const sx = ((i * 197.3 + Math.sin(t * 0.4 + i) * 35) % width + width) % width
    const progress = (t * (0.14 + (i % 5) * 0.03) + i * 0.17) % 1
    const sy = height - progress * (height + 90)
    const len = 34 + (i % 4) * 18
    const isAmber = i % 3 === 0
    const col = isAmber ? '245, 158, 11' : '20, 184, 166'
    const a = Math.sin(progress * Math.PI) * 0.45
    const g = ctx.createLinearGradient(sx, sy, sx, sy + len)
    g.addColorStop(0, `rgba(${col}, ${a.toFixed(3)})`)
    g.addColorStop(1, `rgba(${col}, 0)`)
    ctx.strokeStyle = g
    ctx.lineWidth = isAmber ? 2 : 1.5
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx, sy + len)
    ctx.stroke()
  }
}

function drawArenaGrid(ctx, width, height, t) {
  const horizonY = height * 0.44
  const centerX = width * 0.5

  const glow = ctx.createRadialGradient(centerX, horizonY, 8, centerX, horizonY, width * 0.48)
  glow.addColorStop(0, 'rgba(245, 158, 11, 0.26)')
  glow.addColorStop(0.32, 'rgba(20, 184, 166, 0.2)')
  glow.addColorStop(1, 'rgba(11, 18, 16, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  const rows = 16
  for (let i = 0; i < rows; i += 1) {
    const p = i / rows + ((t * 0.28) % (1 / rows))
    const curved = Math.pow(p, 2.35)
    const y = horizonY + curved * (height - horizonY + 40)
    const alpha = Math.min(0.42, p * 0.5)
    ctx.strokeStyle = i % 4 === 0
      ? `rgba(245, 158, 11, ${(alpha * 0.8).toFixed(3)})`
      : `rgba(20, 184, 166, ${alpha.toFixed(3)})`
    ctx.lineWidth = 1 + curved * 1.4
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  const cols = 14
  for (let c = -cols; c <= cols; c += 1) {
    const bottomX = centerX + c * (width / 10)
    ctx.strokeStyle = c === 0 ? 'rgba(245, 158, 11, 0.34)' : 'rgba(20, 184, 166, 0.22)'
    ctx.lineWidth = c === 0 ? 1.8 : 1
    ctx.beginPath()
    ctx.moveTo(centerX, horizonY)
    ctx.lineTo(bottomX, height + 20)
    ctx.stroke()
  }
}

function drawEnergyRadar(ctx, width, height, t) {
  const cx = width * 0.56
  const cy = height * 0.48
  const maxR = Math.hypot(width, height) * 0.58

  for (let i = 0; i < 5; i += 1) {
    const p = (t * 0.22 + i * 0.2) % 1
    const r = p * maxR
    const alpha = (1 - p) * 0.32
    ctx.strokeStyle = i % 2 === 0
      ? `rgba(20, 184, 166, ${alpha.toFixed(3)})`
      : `rgba(245, 158, 11, ${(alpha * 0.85).toFixed(3)})`
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.stroke()
  }

  const arcs = [
    { r: 120, speed: 0.7, span: 1.4, color: '20, 184, 166', w: 2.4 },
    { r: 210, speed: -0.45, span: 2.1, color: '245, 158, 11', w: 2 },
    { r: 310, speed: 0.32, span: 1.8, color: '94, 234, 212', w: 1.6 },
  ]
  for (let a = 0; a < arcs.length; a += 1) {
    const arc = arcs[a]
    const start = t * arc.speed + a * 2
    ctx.strokeStyle = `rgba(${arc.color}, 0.4)`
    ctx.lineWidth = arc.w
    ctx.shadowColor = `rgba(${arc.color}, 0.55)`
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.arc(cx, cy, arc.r, start, start + arc.span)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy, arc.r, start + Math.PI, start + Math.PI + arc.span * 0.65)
    ctx.stroke()
  }
  ctx.shadowBlur = 0

  const sweepAngle = t * 0.65
  const sweepGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR * 0.7)
  sweepGrad.addColorStop(0, 'rgba(20, 184, 166, 0.22)')
  sweepGrad.addColorStop(1, 'rgba(20, 184, 166, 0)')
  ctx.fillStyle = sweepGrad
  ctx.beginPath()
  ctx.moveTo(cx, cy)
  ctx.arc(cx, cy, maxR * 0.7, sweepAngle - 0.38, sweepAngle)
  ctx.closePath()
  ctx.fill()
}

export default function AmbientBackground({ mode = 'waves' }) {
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

      if (mode === 'grid') {
        drawArenaGrid(ctx, width, height, t)
      } else if (mode === 'rings') {
        drawEnergyRadar(ctx, width, height, t)
      } else {
        drawPulseWaves(ctx, width, height, t)
      }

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
