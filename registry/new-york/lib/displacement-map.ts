/**
 * Displacement-map generator for the `Glass` family of components.
 *
 * The lens effect rests on SVG's `feDisplacementMap` (and, for the WebGL
 * variant, an equivalent shader): for every pixel of the painted content it
 * reads the matching pixel of a *map* and uses that color to decide which way
 * to push. This module builds that map.
 *
 * Channel layout (all neutral at `128`):
 * - **R** — horizontal displacement (`< 128` pushes left, `> 128` right).
 * - **G** — vertical displacement.
 * - **B** — a baked specular mask (glow + edge highlight).
 * - **A** — the exact lens shape: `255` inside, `0` outside. The alpha doubles
 *   as a clip mask in the filter graph so refraction and blur follow the
 *   rounded geometry, not its bounding rectangle.
 *
 * The map is a signed-distance field of a rounded rectangle turned into a
 * surface normal, with optional spherical-dome curvature, edge splay, an
 * `erf`-based soft falloff across the rim, and a specular term. It is computed
 * with four-fold symmetry — only the top-left quadrant is evaluated and each
 * pixel is mirrored into the other three — so generation is ~4× cheaper.
 *
 * Pure (no DOM) so it is unit-testable and worker-friendly; `renderToDataUrl`
 * wraps it with a canvas to produce the PNG the SVG filter consumes.
 */

/** Fast error-function approximation (`tanh(√π · x)`), for the rim falloff. */
export function erf(x: number): number {
  return Math.tanh(1.7724538509 * x)
}

export interface DomeConstants {
  Rx: number
  Ry: number
  scaleX: number
  scaleY: number
}

/**
 * Mean gradient magnitude of a circular cap of radius `R` sampled across
 * `half`. Used to normalize the dome so its average refraction strength
 * matches the flat profile — `strength` stays perceptually stable as
 * `curvature` changes.
 */
function averageDomeGradient(R: number, half: number): number {
  let sum = 0
  for (let i = 0; i <= 200; i++) {
    const s = (i / 200) * half
    const v = s / Math.sqrt(R * R - s * s)
    sum += i === 0 || i === 200 ? 0.5 * v : v
  }
  return sum / 200
}

/** Sphere radii + normalization for a dome of `depth` px over the lens. */
export function computeDomeConstants(
  depth: number,
  halfWidth: number,
  halfHeight: number,
): DomeConstants {
  const d = Math.max(0.01, Math.min(depth, Math.min(halfWidth, halfHeight) - 1))
  const Rx = (halfWidth * halfWidth + d * d) / (2 * d)
  const Ry = (halfHeight * halfHeight + d * d) / (2 * d)
  const gx = averageDomeGradient(Rx, halfWidth)
  const gy = averageDomeGradient(Ry, halfHeight)
  return {
    Rx,
    Ry,
    scaleX: gx > 0 ? 0.5 / gx : 1,
    scaleY: gy > 0 ? 0.5 / gy : 1,
  }
}

/** Surface gradient of the dome at offset `x` from the lens center. */
export function domeGradient(x: number, R: number, scale: number): number {
  const s = Math.min(x, 0.999 * R)
  return (s / Math.sqrt(R * R - s * s)) * scale
}

export interface DisplacementMapParams {
  /** Square map resolution in px (e.g. 256/512). Higher = crisper rim. */
  size: number
  /** Half the lens width in px. */
  halfWidth: number
  /** Half the lens height in px. */
  halfHeight: number
  /** Corner radius in px (clamped to `min(halfWidth, halfHeight)`). */
  radius: number
  /** Width of the refracting edge band in px (thickness of the "glass rim"). */
  depth: number
  /** Spherical-dome depth in px; `0` = flat (linear) profile. */
  domeDepth: number
  /** Edge splay: `1` = none, `< 1` straightens displacement near the sides. */
  splay: number
  /** Inner specular glow strength, 0–1. */
  glow: number
  /** Glow spread along the specular axis, 0–1. */
  glowSpread: number
  /** Glow falloff exponent. */
  glowExponent: number
  /** Rim edge-highlight strength, 0–1. */
  edgeHighlight: number
  /** Edge-highlight band width in px. */
  edgeWidth: number
  /** Edge-highlight falloff exponent. */
  edgeExponent: number
  /** Specular light direction in degrees. */
  specularAngle: number
}

/**
 * Computes the displacement map as raw RGBA pixels. See the module docblock
 * for the channel layout and the algorithm.
 */
export function computeDisplacementMap(
  p: DisplacementMapParams,
): Uint8ClampedArray {
  const size = p.size
  const half = size >> 1
  const data = new Uint8ClampedArray(size * size * 4)

  const hw = p.halfWidth
  const hh = p.halfHeight
  const cornerR = Math.min(p.radius, Math.min(hw, hh))
  const innerW = Math.max(0, hw - p.depth)
  const innerH = Math.max(0, hh - p.depth)
  const innerR = Math.max(0, Math.min(p.radius, Math.min(innerW, innerH)))
  const falloffK = p.depth > 0 ? 1 / (p.depth * Math.SQRT2) : 1e6

  const hasSpecular = p.glow > 0 || p.edgeHighlight > 0
  const theta = (p.specularAngle * Math.PI) / 180
  const cosT = Math.cos(theta)
  const sinT = Math.sin(theta)
  const glowLo = (1 - p.glowSpread) * Math.SQRT2
  const glowRange = p.glowSpread * Math.SQRT2
  const glowInv = glowRange > 0.001 ? 1 / glowRange : 0
  const edgeInv = p.edgeWidth > 0 ? 1 / p.edgeWidth : 0

  const stepX = (2 * hw) / size
  const stepY = (2 * hh) / size
  const invW = 1 / hw
  const invH = 1 / hh

  const dome = p.domeDepth > 0 ? computeDomeConstants(p.domeDepth, hw, hh) : null
  // Precompute the dome's X-gradient per column (it depends only on x).
  let domeColumns: Float32Array | null = null
  if (dome) {
    domeColumns = new Float32Array(half)
    const rr = dome.Rx * dome.Rx
    const cap = 0.999 * dome.Rx
    for (let c = 0; c < half; c++) {
      const ax = -((c + 0.5) * stepX - hw)
      const s = ax < cap ? ax : cap
      domeColumns[c] = (s / Math.sqrt(rr - s * s)) * dome.scaleX
    }
  }

  const doSplay = p.splay < 1
  const splayMix = 1 - p.splay
  const splayHalf = 0.5 * Math.min(hw, hh)
  const splayInv = splayHalf > 0 ? 1 / splayHalf : 0

  for (let row = 0; row < half; row++) {
    const mirrorRow = size - 1 - row
    const ay = -((row + 0.5) * stepY - hh) // positive y offset (top half)
    const sdfY = ay - hh + cornerR
    const fallY = ay - innerH + innerR
    const gradY = dome
      ? domeGradient(ay, dome.Ry, dome.scaleY)
      : ay * invH > 1
        ? 1
        : ay * invH
    const clampY = ay * invH > 1 ? 1 : ay * invH
    const splayY = doSplay ? Math.max(0, 1 - (hh - ay) * splayInv) : 0

    for (let col = 0; col < half; col++) {
      const mirrorCol = size - 1 - col
      const ax = -((col + 0.5) * stepX - hw) // positive x offset (left half)
      const sdfX = ax - hw + cornerR

      // Signed distance to the rounded-rect lens boundary.
      const ox = sdfX > 0 ? sdfX : 0
      const oy = sdfY > 0 ? sdfY : 0
      const oo = ox * ox + oy * oy
      const sdf =
        (oo > 0 ? Math.sqrt(oo) : 0) +
        (sdfX > sdfY ? (sdfX > 0 ? 0 : sdfX) : sdfY > 0 ? 0 : sdfY) -
        cornerR

      const iTL = (row * size + col) * 4
      const iTR = (row * size + mirrorCol) * 4
      const iBL = (mirrorRow * size + col) * 4
      const iBR = (mirrorRow * size + mirrorCol) * 4

      if (sdf >= 0) {
        // Outside the lens: neutral color, transparent (alpha = lens mask).
        data[iTL] = data[iTL + 1] = data[iTL + 2] = 128
        data[iTR] = data[iTR + 1] = data[iTR + 2] = 128
        data[iBL] = data[iBL + 1] = data[iBL + 2] = 128
        data[iBR] = data[iBR + 1] = data[iBR + 2] = 128
        data[iTL + 3] = data[iTR + 3] = data[iBL + 3] = data[iBR + 3] = 0
        continue
      }

      let dispX =
        dome && domeColumns ? domeColumns[col] : ax * invW > 1 ? 1 : ax * invW
      let dispY = gradY

      if (doSplay) {
        const attX = splayY * splayMix // damps X displacement near top/bottom
        const attY = Math.max(0, 1 - (hw - ax) * splayInv) * splayMix // near sides
        if (attX > 0.001 || attY > 0.001) {
          const x0 = dispX
          const y0 = dispY
          dispX = x0 * (1 - attX)
          dispY = y0 * (1 - attY)
          const m0 = Math.sqrt(x0 * x0 + y0 * y0)
          const m1 = Math.sqrt(dispX * dispX + dispY * dispY)
          if (m1 > 0.001) {
            const k = m0 / m1
            dispX *= k
            dispY *= k
          }
        }
      }

      // Smooth falloff: flat center, ramping up across the edge band.
      const ex = ax - innerW + innerR
      const rx = ex > 0 ? ex : 0
      const ry = fallY > 0 ? fallY : 0
      const innerSdf =
        Math.sqrt(rx * rx + ry * ry) +
        (ex > fallY ? (ex > 0 ? 0 : ex) : fallY > 0 ? 0 : fallY) -
        innerR
      const fall = 0.5 * (1 + erf(innerSdf * falloffK))

      const hx = 0.5 * dispX * fall
      const hy = 0.5 * dispY * fall
      const rPlus = ((0.5 + hx) * 255 + 0.5) | 0
      const rMinus = ((0.5 - hx) * 255 + 0.5) | 0
      const gPlus = ((0.5 + hy) * 255 + 0.5) | 0
      const gMinus = ((0.5 - hy) * 255 + 0.5) | 0

      let bSum = 128
      let bDiff = 128
      if (hasSpecular) {
        const px = (ax * invW > 1 ? 1 : ax * invW) * cosT
        const py = clampY * sinT
        const projSum = Math.abs(px + py) // TL and BR quadrants
        const projDiff = Math.abs(px - py) // TR and BL quadrants

        let band = 0
        if (p.edgeHighlight > 0) {
          band = 1 + sdf * edgeInv
          if (band < 0) band = 0
        }

        let vSum = 0
        let vDiff = 0
        if (p.glow > 0) {
          const tS = (projSum - glowLo) * glowInv
          vSum +=
            p.glow * Math.pow(tS < 0 ? 0 : tS > 1 ? 1 : tS, p.glowExponent) * fall
          const tD = (projDiff - glowLo) * glowInv
          vDiff +=
            p.glow * Math.pow(tD < 0 ? 0 : tD > 1 ? 1 : tD, p.glowExponent) * fall
        }
        if (p.edgeHighlight > 0) {
          vSum += p.edgeHighlight * band * Math.pow(projSum, p.edgeExponent)
          vDiff += p.edgeHighlight * band * Math.pow(projDiff, p.edgeExponent)
        }
        if (vSum > 1) vSum = 1
        if (vDiff > 1) vDiff = 1
        bSum = (127 * vSum + 128 + 0.5) | 0
        bDiff = (127 * vDiff + 128 + 0.5) | 0
      }

      data[iTL] = rPlus
      data[iTL + 1] = gPlus
      data[iTL + 2] = bSum
      data[iTL + 3] = 255
      data[iTR] = rMinus
      data[iTR + 1] = gPlus
      data[iTR + 2] = bDiff
      data[iTR + 3] = 255
      data[iBL] = rPlus
      data[iBL + 1] = gMinus
      data[iBL + 2] = bDiff
      data[iBL + 3] = 255
      data[iBR] = rMinus
      data[iBR + 1] = gMinus
      data[iBR + 2] = bSum
      data[iBR + 3] = 255
    }
  }

  return data
}

/**
 * Renders the displacement map to a PNG data URL via a (reusable) canvas.
 * Pass a long-lived canvas to avoid per-frame allocation.
 */
export function renderToDataUrl(
  p: DisplacementMapParams,
  canvas: HTMLCanvasElement = document.createElement("canvas"),
): string {
  canvas.width = p.size
  canvas.height = p.size
  const ctx = canvas.getContext("2d")
  if (!ctx) return ""
  const image = ctx.createImageData(p.size, p.size)
  image.data.set(computeDisplacementMap(p))
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}
