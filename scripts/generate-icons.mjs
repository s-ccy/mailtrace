#!/usr/bin/env node
// Renders the MailTrace icon (envelope + magnifier with a hop trace) with built-in Node
// modules only, then writes:
//   src-tauri/icons/icon.svg          vector reference of the desktop icon
//   src-tauri/icons/app-icon.png      1024x1024 source, fed to `tauri icon` for the desktop set
//   android/app/src/main/res/...      launcher icons (legacy, round, adaptive foreground) and splash screens
// Usage: `npm run icons` (pass --skip-tauri to only render the PNG sources).
import { execFileSync } from 'node:child_process'
import { deflateSync } from 'node:zlib'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const COLOURS = {
  bgStart: [0x12, 0x40, 0x6a],
  bgEnd: [0x0e, 0x6e, 0x8c],
  androidBg: '#0F4C75',
  dark: [0x0b, 0x2a, 0x44],
  paper: [0xf1, 0xf5, 0xf9],
  accent: [0xf5, 0x9e, 0x0b],
  trace: [0xff, 0xff, 0xff],
}

// Glyph geometry in a unit box; mapped into each target canvas.
const G = {
  envelope: { x0: 0.04, y0: 0.14, x1: 0.76, y1: 0.64, r: 0.06 },
  flap: [[0.06, 0.17], [0.4, 0.42], [0.74, 0.17]],
  flapHalfWidth: 0.028,
  lens: { cx: 0.66, cy: 0.62, outer: 0.21, inner: 0.15, gap: 0.235 },
  trace: [[0.56, 0.66], [0.64, 0.57], [0.74, 0.64]],
  traceHalfWidth: 0.016,
  traceDot: 0.03,
  handle: { a: [0.81, 0.77], b: [0.95, 0.91], halfWidth: 0.045 },
}

const hex = (rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`
const parseHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

function inRoundedRect(x, y, { x0, y0, x1, y1, r }) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = Math.min(Math.max(x, x0 + r), x1 - r)
  const cy = Math.min(Math.max(y, y0 + r), y1 - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

function distToSegment(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy))
}

function nearPolyline(x, y, points, halfWidth) {
  for (let i = 0; i < points.length - 1; i += 1) {
    if (distToSegment(x, y, points[i], points[i + 1]) <= halfWidth) return true
  }
  return false
}

// Returns the glyph colour at unit-box coordinates, or null when transparent.
function glyphColour(gx, gy) {
  const { lens, handle } = G
  const dLens = Math.hypot(gx - lens.cx, gy - lens.cy)
  if (distToSegment(gx, gy, handle.a, handle.b) <= handle.halfWidth) return COLOURS.accent
  if (dLens <= lens.outer && dLens >= lens.inner) return COLOURS.accent
  if (dLens < lens.inner) {
    const onTrace =
      nearPolyline(gx, gy, G.trace, G.traceHalfWidth) ||
      G.trace.some(([px, py]) => Math.hypot(gx - px, gy - py) <= G.traceDot)
    return onTrace ? COLOURS.trace : COLOURS.dark
  }
  if (dLens <= lens.gap && inRoundedRect(gx, gy, G.envelope)) return COLOURS.dark
  if (inRoundedRect(gx, gy, G.envelope)) {
    return nearPolyline(gx, gy, G.flap, G.flapHalfWidth) ? COLOURS.dark : COLOURS.paper
  }
  return null
}

function gradientColour(x, y) {
  const t = Math.max(0, Math.min(1, (x + y) / 2))
  return COLOURS.bgStart.map((c, i) => Math.round(c + (COLOURS.bgEnd[i] - c) * t))
}

/**
 * @param {number} width
 * @param {number} height
 * @param {{ background: 'none' | 'rounded' | 'circle' | 'solid', solid?: number[], glyph: { x: number, y: number, size: number } }} spec
 *   glyph box and background shapes are expressed in pixels of the target canvas.
 */
function render(width, height, spec) {
  const samples = 4
  const out = Buffer.alloc(width * height * 4)
  const side = Math.min(width, height)
  const rounded = { x0: side * 0.04, y0: side * 0.04, x1: side * 0.96, y1: side * 0.96, r: side * 0.22 }
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const x = px + (sx + 0.5) / samples
          const y = py + (sy + 0.5) / samples
          let colour = glyphColour((x - spec.glyph.x) / spec.glyph.size, (y - spec.glyph.y) / spec.glyph.size)
          if (!colour) {
            if (spec.background === 'solid') colour = spec.solid
            else if (spec.background === 'rounded' && inRoundedRect(x, y, rounded)) colour = gradientColour(x / side, y / side)
            else if (spec.background === 'circle' && Math.hypot(x - width / 2, y - height / 2) <= side * 0.48) {
              colour = gradientColour(x / side, y / side)
            }
          } else if (spec.background === 'rounded' && !inRoundedRect(x, y, rounded)) {
            colour = null
          }
          if (colour) {
            r += colour[0]
            g += colour[1]
            b += colour[2]
            a += 1
          }
        }
      }
      const i = (py * width + px) * 4
      if (a > 0) {
        out[i] = Math.round(r / a)
        out[i + 1] = Math.round(g / a)
        out[i + 2] = Math.round(b / a)
        out[i + 3] = Math.round((a / (samples * samples)) * 255)
      }
    }
  }
  return out
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function writePng(path, width, height, spec) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, encodePng(width, height, render(width, height, spec)))
  console.log(`wrote ${path.slice(root.length + 1)} (${width}x${height})`)
}

function pngSize(path) {
  const b = readFileSync(path)
  return [b.readUInt32BE(16), b.readUInt32BE(20)]
}

function svg() {
  const s = 1024
  const box = { x: s * 0.12, size: s * 0.76 }
  const m = (v) => +(box.x + v * box.size).toFixed(2)
  const l = (v) => +(v * box.size).toFixed(2)
  const { envelope: e, lens, handle } = G
  const pts = (list) => list.map(([x, y]) => `${m(x)},${m(y)}`).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s}" height="${s}">
  <title>MailTrace</title>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${hex(COLOURS.bgStart)}"/>
      <stop offset="1" stop-color="${hex(COLOURS.bgEnd)}"/>
    </linearGradient>
    <clipPath id="env"><rect x="${m(e.x0)}" y="${m(e.y0)}" width="${l(e.x1 - e.x0)}" height="${l(e.y1 - e.y0)}" rx="${l(e.r)}"/></clipPath>
  </defs>
  <rect x="${s * 0.04}" y="${s * 0.04}" width="${s * 0.92}" height="${s * 0.92}" rx="${s * 0.22}" fill="url(#bg)"/>
  <rect x="${m(e.x0)}" y="${m(e.y0)}" width="${l(e.x1 - e.x0)}" height="${l(e.y1 - e.y0)}" rx="${l(e.r)}" fill="${hex(COLOURS.paper)}"/>
  <g clip-path="url(#env)">
    <polyline points="${pts(G.flap)}" fill="none" stroke="${hex(COLOURS.dark)}" stroke-width="${l(G.flapHalfWidth * 2)}" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${m(lens.cx)}" cy="${m(lens.cy)}" r="${l(lens.gap)}" fill="${hex(COLOURS.dark)}"/>
  </g>
  <line x1="${m(handle.a[0])}" y1="${m(handle.a[1])}" x2="${m(handle.b[0])}" y2="${m(handle.b[1])}" stroke="${hex(COLOURS.accent)}" stroke-width="${l(handle.halfWidth * 2)}" stroke-linecap="round"/>
  <circle cx="${m(lens.cx)}" cy="${m(lens.cy)}" r="${l((lens.outer + lens.inner) / 2)}" fill="${hex(COLOURS.dark)}" stroke="${hex(COLOURS.accent)}" stroke-width="${l(lens.outer - lens.inner)}"/>
  <polyline points="${pts(G.trace)}" fill="none" stroke="${hex(COLOURS.trace)}" stroke-width="${l(G.traceHalfWidth * 2)}" stroke-linecap="round" stroke-linejoin="round"/>
${G.trace.map(([x, y]) => `  <circle cx="${m(x)}" cy="${m(y)}" r="${l(G.traceDot)}" fill="${hex(COLOURS.trace)}"/>`).join('\n')}
</svg>
`
}

const iconsDir = join(root, 'src-tauri', 'icons')
mkdirSync(iconsDir, { recursive: true })
writeFileSync(join(iconsDir, 'icon.svg'), svg())
writePng(join(iconsDir, 'app-icon.png'), 1024, 1024, {
  background: 'rounded',
  glyph: { x: 1024 * 0.12, y: 1024 * 0.12, size: 1024 * 0.76 },
})

const res = join(root, 'android', 'app', 'src', 'main', 'res')
if (existsSync(res)) {
  const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
  for (const [density, scale] of Object.entries(densities)) {
    const dir = join(res, `mipmap-${density}`)
    const legacy = Math.round(48 * scale)
    const fg = Math.round(108 * scale)
    writePng(join(dir, 'ic_launcher.png'), legacy, legacy, {
      background: 'rounded',
      glyph: { x: legacy * 0.16, y: legacy * 0.16, size: legacy * 0.68 },
    })
    writePng(join(dir, 'ic_launcher_round.png'), legacy, legacy, {
      background: 'circle',
      glyph: { x: legacy * 0.2, y: legacy * 0.2, size: legacy * 0.6 },
    })
    // Adaptive foreground: keep the glyph inside the 66dp safe zone of the 108dp canvas.
    writePng(join(dir, 'ic_launcher_foreground.png'), fg, fg, {
      background: 'none',
      glyph: { x: fg * 0.27, y: fg * 0.27, size: fg * 0.46 },
    })
  }
  writeFileSync(
    join(res, 'values', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${COLOURS.androidBg}</color>\n</resources>\n`,
  )
  const splashDirs = ['drawable', ...['land', 'port'].flatMap((o) => Object.keys(densities).map((d) => `drawable-${o}-${d}`))]
  for (const dirName of splashDirs) {
    const file = join(res, dirName, 'splash.png')
    if (!existsSync(file)) continue
    const [w, h] = pngSize(file)
    const size = Math.round(Math.min(w, h) * 0.32)
    writePng(file, w, h, {
      background: 'solid',
      solid: parseHex(COLOURS.androidBg),
      glyph: { x: (w - size) / 2, y: (h - size) / 2, size },
    })
  }
} else {
  console.log('android/ not found; skipped Android launcher icons')
}

if (!process.argv.includes('--skip-tauri')) {
  const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
  execFileSync(process.execPath, [cli, 'icon', join(iconsDir, 'app-icon.png')], { cwd: root, stdio: 'inherit' })
  // Tauri also emits Android/iOS sets; Android is packaged with Capacitor and iOS is not targeted.
  for (const dir of ['android', 'ios']) rmSync(join(iconsDir, dir), { recursive: true, force: true })
}
