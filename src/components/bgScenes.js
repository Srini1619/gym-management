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
    ctx.beginPath()
    for (let x = 0; x <= width + 12; x += 12) {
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

    ctx.lineTo(width + 12, height)
    ctx.lineTo(0, height)
    ctx.closePath()
    const fill = ctx.createLinearGradient(0, baseY - cfg.amp, 0, Math.min(height, baseY + 190))
    fill.addColorStop(0, `rgba(${cfg.color}, ${(cfg.alpha * 0.22).toFixed(3)})`)
    fill.addColorStop(1, `rgba(${cfg.color}, 0)`)
    ctx.shadowBlur = 0
    ctx.fillStyle = fill
    ctx.fill()
  }
}

function ecgSample(phase) {
  const p = ((phase % 1) + 1) % 1
  if (p > 0.12 && p < 0.18) return Math.sin(((p - 0.12) / 0.06) * Math.PI) * 0.22
  if (p >= 0.26 && p < 0.29) return -((p - 0.26) / 0.03) * 0.28
  if (p >= 0.29 && p < 0.33) return -0.28 + ((p - 0.29) / 0.04) * 1.48
  if (p >= 0.33 && p < 0.37) return 1.2 - ((p - 0.33) / 0.04) * 1.68
  if (p >= 0.37 && p < 0.41) return -0.48 + ((p - 0.37) / 0.04) * 0.48
  if (p >= 0.5 && p < 0.62) return Math.sin(((p - 0.5) / 0.12) * Math.PI) * 0.3
  return 0
}

function drawHeartbeat(ctx, width, height, t) {
  const lines = [
    { y: height * 0.32, color: '20, 184, 166', amp: 54, speed: 0.36, scale: 0.0032 },
    { y: height * 0.56, color: '245, 158, 11', amp: 68, speed: 0.44, scale: 0.0026 },
    { y: height * 0.78, color: '94, 234, 212', amp: 40, speed: 0.28, scale: 0.0038 },
  ]
  const sweepX = (t * 210) % (width + 180)

  for (const line of lines) {
    ctx.beginPath()
    for (let x = 0; x <= width; x += 6) {
      const val = ecgSample(x * line.scale - t * line.speed)
      const y = line.y - val * line.amp
      if (x === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = `rgba(${line.color}, 0.38)`
    ctx.lineWidth = 2.2
    ctx.shadowColor = `rgba(${line.color}, 0.7)`
    ctx.shadowBlur = 12
    ctx.stroke()

    const headX = sweepX % (width + 100)
    const headY = line.y - ecgSample(headX * line.scale - t * line.speed) * line.amp
    const dotGrad = ctx.createRadialGradient(headX, headY, 0, headX, headY, 24)
    dotGrad.addColorStop(0, `rgba(${line.color}, 0.85)`)
    dotGrad.addColorStop(1, `rgba(${line.color}, 0)`)
    ctx.shadowBlur = 0
    ctx.fillStyle = dotGrad
    ctx.beginPath()
    ctx.arc(headX, headY, 24, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawDumbbellIcon(ctx, size) {
  ctx.beginPath()
  ctx.moveTo(-size * 0.72, 0)
  ctx.lineTo(size * 0.72, 0)
  ctx.moveTo(-size * 0.56, -size * 0.38)
  ctx.lineTo(-size * 0.56, size * 0.38)
  ctx.moveTo(-size * 0.8, -size * 0.24)
  ctx.lineTo(-size * 0.8, size * 0.24)
  ctx.moveTo(size * 0.56, -size * 0.38)
  ctx.lineTo(size * 0.56, size * 0.38)
  ctx.moveTo(size * 0.8, -size * 0.24)
  ctx.lineTo(size * 0.8, size * 0.24)
  ctx.stroke()
}

function drawFloatingIron(ctx, width, height, t) {
  const count = 14
  for (let i = 0; i < count; i += 1) {
    const seed = i * 137.5
    const x = ((seed * 3.1 + Math.sin(t * 0.28 + i) * 60) % (width + 100) + width + 100) % (width + 100) - 50
    const y = ((height + 90) - ((t * (22 + (i % 5) * 9) + i * 110) % (height + 180)))
    const size = 24 + (i % 4) * 14
    const angle = t * ((i % 2 === 0 ? 1 : -1) * 0.38) + i
    const isAmber = i % 3 === 0

    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.strokeStyle = isAmber ? 'rgba(245, 158, 11, 0.28)' : 'rgba(20, 184, 166, 0.28)'
    ctx.lineWidth = 3.2
    ctx.lineCap = 'round'
    ctx.shadowColor = isAmber ? 'rgba(245, 158, 11, 0.45)' : 'rgba(20, 184, 166, 0.45)'
    ctx.shadowBlur = 10
    drawDumbbellIcon(ctx, size)
    ctx.restore()
  }
}

function drawBumperPlates(ctx, width, height, t) {
  const plates = [
    { x: 0.16, y: 0.28, r: 95, speed: 0.35, color: '20, 184, 166', slots: 4 },
    { x: 0.84, y: 0.26, r: 120, speed: -0.28, color: '245, 158, 11', slots: 6 },
    { x: 0.72, y: 0.78, r: 150, speed: 0.22, color: '20, 184, 166', slots: 6 },
    { x: 0.22, y: 0.8, r: 80, speed: -0.46, color: '94, 234, 212', slots: 4 },
  ]
  for (const plate of plates) {
    const cx = width * plate.x
    const cy = height * plate.y
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(t * plate.speed)
    ctx.strokeStyle = `rgba(${plate.color}, 0.26)`
    ctx.lineWidth = 10
    ctx.beginPath()
    ctx.arc(0, 0, plate.r, 0, Math.PI * 2)
    ctx.stroke()

    ctx.lineWidth = 2
    ctx.strokeStyle = `rgba(${plate.color}, 0.38)`
    ctx.beginPath()
    ctx.arc(0, 0, plate.r * 0.68, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, plate.r * 0.22, 0, Math.PI * 2)
    ctx.stroke()

    for (let s = 0; s < plate.slots; s += 1) {
      const ang = (s / plate.slots) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(0, 0, plate.r * 0.46, ang, ang + 0.42)
      ctx.stroke()
    }
    ctx.restore()
  }
}

function drawBurnEmbers(ctx, width, height, t) {
  const glow = ctx.createLinearGradient(0, height, 0, height * 0.4)
  glow.addColorStop(0, 'rgba(245, 158, 11, 0.2)')
  glow.addColorStop(0.55, 'rgba(13, 148, 136, 0.1)')
  glow.addColorStop(1, 'rgba(11, 18, 16, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  for (let i = 0; i < 42; i += 1) {
    const p = (t * (0.16 + (i % 6) * 0.04) + i * 0.09) % 1
    const baseX = ((i * 89.7) % width + width) % width
    const x = baseX + Math.sin(t * 1.4 + i * 1.7) * 32
    const y = height - p * (height + 40)
    const r = (1 - p * 0.55) * (2.4 + (i % 4) * 1.4)
    const isBrass = i % 2 === 0
    const alpha = Math.sin(p * Math.PI) * 0.72
    const col = isBrass ? '245, 158, 11' : '20, 184, 166'
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 4.5)
    grad.addColorStop(0, `rgba(${col}, ${alpha.toFixed(3)})`)
    grad.addColorStop(1, `rgba(${col}, 0)`)
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(x, y, r * 4.5, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawSprintStreaks(ctx, width, height, t) {
  for (let i = 0; i < 28; i += 1) {
    const speed = 260 + (i % 5) * 140
    const len = 90 + (i % 4) * 70
    const x = ((t * speed + i * 173) % (width + len * 2)) - len
    const y = ((i * 67.3) % height)
    const isAmber = i % 4 === 0
    const col = isAmber ? '245, 158, 11' : '20, 184, 166'
    const grad = ctx.createLinearGradient(x - len, y, x, y)
    grad.addColorStop(0, `rgba(${col}, 0)`)
    grad.addColorStop(1, `rgba(${col}, ${isAmber ? '0.42' : '0.32'})`)
    ctx.strokeStyle = grad
    ctx.lineWidth = isAmber ? 2.4 : 1.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - len, y)
    ctx.lineTo(x, y)
    ctx.stroke()
  }
}

function drawPrEqualizer(ctx, width, height, t) {
  const count = Math.max(18, Math.floor(width / 46))
  const barW = width / count
  for (let i = 0; i < count; i += 1) {
    const energy =
      (Math.sin(t * 2.4 + i * 0.45) * 0.5 + 0.5) * 0.58 +
      (Math.cos(t * 1.5 - i * 0.27) * 0.5 + 0.5) * 0.42
    const h = 40 + energy * (height * 0.55)
    const x = i * barW + 5
    const y = height - h
    const grad = ctx.createLinearGradient(0, height, 0, y)
    grad.addColorStop(0, 'rgba(13, 148, 136, 0.28)')
    grad.addColorStop(0.75, 'rgba(20, 184, 166, 0.22)')
    grad.addColorStop(1, 'rgba(245, 158, 11, 0.42)')
    ctx.fillStyle = grad
    ctx.fillRect(x, y, Math.max(6, barW - 10), h)

    ctx.fillStyle = 'rgba(245, 158, 11, 0.55)'
    ctx.fillRect(x, y - 5, Math.max(6, barW - 10), 3)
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

  for (let c = -14; c <= 14; c += 1) {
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
    ctx.beginPath()
    ctx.arc(cx, cy, arc.r, start, start + arc.span)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy, arc.r, start + Math.PI, start + Math.PI + arc.span * 0.65)
    ctx.stroke()
  }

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

function drawCarbonHex(ctx, width, height, t) {
  const r = 44
  const dx = r * 1.5
  const dy = r * Math.sqrt(3)
  for (let col = -1; col < width / dx + 2; col += 1) {
    for (let row = -1; row < height / dy + 2; row += 1) {
      const cx = col * dx
      const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2)
      const wave = Math.sin(t * 1.6 + col * 0.45 + row * 0.35) * 0.5 + 0.5
      if (wave < 0.22) continue
      const isAmber = (col + row) % 7 === 0
      ctx.strokeStyle = isAmber
        ? `rgba(245, 158, 11, ${(wave * 0.28).toFixed(3)})`
        : `rgba(20, 184, 166, ${(wave * 0.24).toFixed(3)})`
      ctx.lineWidth = 1.2
      ctx.beginPath()
      for (let k = 0; k < 6; k += 1) {
        const ang = (k / 6) * Math.PI * 2
        const px = cx + Math.cos(ang) * (r - 5)
        const py = cy + Math.sin(ang) * (r - 5)
        if (k === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.stroke()
    }
  }
}

function drawRepMatrix(ctx, width, height, t) {
  const gap = 36
  for (let x = 20; x < width; x += gap) {
    for (let y = 20; y < height; y += gap) {
      const dist = Math.hypot(x - width * 0.5, y - height * 0.5)
      const pulse = Math.sin(dist * 0.015 - t * 2.4) * 0.5 + 0.5
      const r = 1.4 + pulse * 3.1
      const isGold = pulse > 0.86
      ctx.fillStyle = isGold
        ? `rgba(245, 158, 11, ${(pulse * 0.45).toFixed(3)})`
        : `rgba(20, 184, 166, ${(pulse * 0.3).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawTempoArcs(ctx, width, height, t) {
  const cx = width * 0.5
  const cy = -40
  for (let i = 0; i < 6; i += 1) {
    const r = 180 + i * 115
    const swing = Math.sin(t * (1.2 - i * 0.12) + i * 0.7) * 0.55
    const ang = Math.PI * 0.5 + swing
    const bx = cx + Math.cos(ang) * r
    const by = cy + Math.sin(ang) * r
    const isAmber = i % 2 === 0

    ctx.strokeStyle = isAmber ? 'rgba(245, 158, 11, 0.18)' : 'rgba(20, 184, 166, 0.18)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(cx, cy, r, Math.PI * 0.25, Math.PI * 0.75)
    ctx.stroke()

    const grad = ctx.createRadialGradient(bx, by, 0, bx, by, 26)
    grad.addColorStop(0, isAmber ? 'rgba(245, 158, 11, 0.7)' : 'rgba(20, 184, 166, 0.7)')
    grad.addColorStop(1, 'rgba(20, 184, 166, 0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(bx, by, 26, 0, Math.PI * 2)
    ctx.fill()
  }
}

export const SCENE_RENDERERS = {
  waves: drawPulseWaves,
  heartbeat: drawHeartbeat,
  dumbbells: drawFloatingIron,
  plates: drawBumperPlates,
  fire: drawBurnEmbers,
  speed: drawSprintStreaks,
  bars: drawPrEqualizer,
  grid: drawArenaGrid,
  rings: drawEnergyRadar,
  hex: drawCarbonHex,
  matrix: drawRepMatrix,
  tempo: drawTempoArcs,
}
