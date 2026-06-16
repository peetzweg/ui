/**
 * WebGL refraction engine for `GlassVideo`.
 *
 * SVG `feDisplacementMap` can't reliably refract live `<video>` (Safari in
 * particular), so the video lens is done on the GPU instead. It reuses the
 * same idea as the SVG path — a displacement map whose R/G channels bend
 * pixels and whose B channel carries a specular highlight — but the map is
 * sampled in a fragment shader and applied to a video texture, and a single
 * map can hold several lenses at once (up to 3 circles + 1 rounded-rect bar,
 * e.g. play / skip / scrub controls).
 *
 * Two pieces:
 * - `generateComboMap` rasterizes every lens region into one bounding-box map
 *   (same SDF + `erf` falloff + dome + specular math as the SVG generator).
 * - `createRefractionRenderer` owns the GL program, textures and the per-frame
 *   draw: upload the video frame, optionally blur it (2-pass separable
 *   Gaussian), then refract.
 */

import {
  computeDomeConstants,
  domeGradient,
  erf,
} from "@/registry/new-york/lib/displacement-map"

// ----- Shaders ---------------------------------------------------------------

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  // Flip Y so UV (0,0) = top-left, matching HTML/CSS coordinates.
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

// Separable 9-tap Gaussian; run once horizontally, once vertically.
const BLUR = `
precision highp float;
uniform sampler2D u_source;
uniform vec2 u_dir;
varying vec2 v_uv;
void main() {
  vec4 c = texture2D(u_source, v_uv) * 0.2042;
  c += (texture2D(u_source, v_uv + 1.0 * u_dir) + texture2D(u_source, v_uv - 1.0 * u_dir)) * 0.1801;
  c += (texture2D(u_source, v_uv + 2.0 * u_dir) + texture2D(u_source, v_uv - 2.0 * u_dir)) * 0.1240;
  c += (texture2D(u_source, v_uv + 3.0 * u_dir) + texture2D(u_source, v_uv - 3.0 * u_dir)) * 0.0663;
  c += (texture2D(u_source, v_uv + 4.0 * u_dir) + texture2D(u_source, v_uv - 4.0 * u_dir)) * 0.0276;
  gl_FragColor = c;
}`

const LENS = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform sampler2D u_video;
uniform sampler2D u_map;
uniform sampler2D u_blurred;
uniform float u_baseScale[3];
uniform float u_ratioX[3];
uniform float u_ratioY[3];
uniform float u_chromaAmount;
uniform float u_specStrength;
uniform float u_adaptStrength;
uniform float u_specLumaLow;
uniform float u_specLumaHigh;
uniform float u_hasBlur;
uniform vec4 u_bbox;          // (x, y, w, h) normalised, y=0 at top
uniform vec3 u_circles[3];    // (cx, cy, radius) in bbox pixel space
uniform float u_scale[3];     // per-circle press scale (1 = unscaled)
uniform vec4 u_bar;           // (cx, cy, w, h) in bbox pixel space; w<=0 = inactive
uniform float u_barRadius;
uniform float u_barBaseScale;
uniform float u_barRatioX;
uniform float u_barRatioY;
uniform vec2 u_bboxSize;
varying vec2 v_uv;
void main() {
  vec2 uv = v_uv;
  vec2 bMin = u_bbox.xy;
  vec2 bSize = u_bbox.zw;
  vec2 bMax = bMin + bSize;
  if (uv.x < bMin.x || uv.x > bMax.x || uv.y < bMin.y || uv.y > bMax.y) {
    gl_FragColor = texture2D(u_video, uv);
    return;
  }
  vec2 mUV = (uv - bMin) / bSize;
  vec2 pxPos = mUV * u_bboxSize;
  float mask = 0.0;
  float baseScale = 0.0;
  float ratioX = 0.0;
  float ratioY = 0.0;
  vec2 domCenter = pxPos;
  float domScale = 1.0;
  float domDist = 1.0;
  for (int i = 0; i < 3; i++) {
    if (u_circles[i].z < 0.1) continue;
    float s = max(u_scale[i], 0.001);
    float R = u_circles[i].z;
    float rho = length(pxPos - u_circles[i].xy);
    float dist = rho - R * s;
    float aa = max(fwidth(dist), 1.0);
    float m = 1.0 - smoothstep(-aa, aa, dist);
    if (m > mask) { mask = m; baseScale = u_baseScale[i]; ratioX = u_ratioX[i]; ratioY = u_ratioY[i]; }
    float nd = rho / (R * max(1.0, s) + 4.0);
    if (nd < domDist) { domDist = nd; domCenter = u_circles[i].xy; domScale = s; }
  }
  if (u_bar.z > 0.1 && u_bar.w > 0.1) {
    vec2 q = abs(pxPos - u_bar.xy) - u_bar.zw * 0.5 + vec2(u_barRadius);
    float barDist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_barRadius;
    float aaBar = max(fwidth(barDist), 1.0);
    float mBar = 1.0 - smoothstep(-aaBar, aaBar, barDist);
    if (mBar > mask) { mask = mBar; baseScale = u_barBaseScale; ratioX = u_barRatioX; ratioY = u_barRatioY; }
  }
  vec2 scaledPx = domCenter + (pxPos - domCenter) / domScale;
  vec4 d = texture2D(u_map, scaledPx / u_bboxSize);
  float sr = d.r * ratioX + 0.5 * (1.0 - ratioX);
  float sg = d.g * ratioY + 0.5 * (1.0 - ratioY);
  vec2 off = vec2(sr - 0.5, sg - 0.5) * baseScale;
  vec4 color;
  if (u_chromaAmount > 0.001) {
    float sR = 1.0 + u_chromaAmount * 0.2;
    float sG = 1.0 + u_chromaAmount * 0.1;
    if (u_hasBlur > 0.5) {
      color.r = mix(texture2D(u_video, clamp(uv + off * sR, 0.0, 1.0)).r, texture2D(u_blurred, clamp(uv + off * sR, 0.0, 1.0)).r, mask);
      color.g = mix(texture2D(u_video, clamp(uv + off * sG, 0.0, 1.0)).g, texture2D(u_blurred, clamp(uv + off * sG, 0.0, 1.0)).g, mask);
      color.b = mix(texture2D(u_video, clamp(uv + off, 0.0, 1.0)).b, texture2D(u_blurred, clamp(uv + off, 0.0, 1.0)).b, mask);
    } else {
      color.r = texture2D(u_video, clamp(uv + off * sR, 0.0, 1.0)).r;
      color.g = texture2D(u_video, clamp(uv + off * sG, 0.0, 1.0)).g;
      color.b = texture2D(u_video, clamp(uv + off, 0.0, 1.0)).b;
    }
    color.a = 1.0;
  } else {
    vec2 duv = clamp(uv + off, 0.0, 1.0);
    if (u_hasBlur > 0.5) color = mix(texture2D(u_video, duv), texture2D(u_blurred, duv), mask);
    else color = texture2D(u_video, duv);
  }
  // Adaptive specular: additive over dark video, multiplicative over bright,
  // blended by the sampled luma. Plus a gentle pull toward mid-gray.
  float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
  float spec = d.b - 0.502;
  float lumaLo = min(u_specLumaLow, u_specLumaHigh);
  float lumaHi = max(u_specLumaLow, u_specLumaHigh);
  float darkBlend = smoothstep(lumaLo, lumaHi, luma);
  vec3 specAdd = color.rgb + spec * u_specStrength;
  vec3 specMul = color.rgb * (1.0 - spec * u_specStrength);
  color.rgb = mix(specAdd, specMul, darkBlend);
  color.rgb = max(color.rgb, vec3(0.0));
  color.rgb += (0.5 - luma) * u_adaptStrength * mask;
  gl_FragColor = color;
}`

// ----- Combined displacement map (circles + bar) -----------------------------

export interface ComboRegion {
  isRect?: boolean
  /** Center X in bbox-local px. */
  cx: number
  /** Center Y in bbox-local px. */
  cy: number
  /** Half width (circle radius) in px. */
  hw: number
  /** Half height in px (rects). Defaults to `hw`. */
  hh?: number
  /** Corner radius in px (rects). */
  cornerRadius?: number
  domeDepth?: number
}

export interface ComboCommon {
  depth: number
  domeDepth: number
  specularRotation: number
  glowStrength: number
  glowSpread: number
  glowExponent: number
  edgeStrength: number
  edgeWidth: number
  edgeExponent: number
}

/**
 * Rasterizes every lens region into a single bounding-box displacement map
 * (R/G = bend, B = specular). Outside every region the pixel is neutral.
 */
export function generateComboMap(
  canvas: HTMLCanvasElement,
  bboxW: number,
  bboxH: number,
  regions: ComboRegion[],
  common: ComboCommon,
): void {
  const p = canvas.width
  const f = canvas.height
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  const img = ctx.createImageData(p, f)
  const D = img.data

  const R = regions.map((e) => {
    const depth = common.depth
    const dd = e.domeDepth ?? common.domeDepth
    const dome = dd > 0 && !e.isRect ? computeDomeConstants(dd, e.hw, e.hw) : null
    const v = (common.specularRotation * Math.PI) / 180
    const glowStrength = common.glowStrength
    const glowSpread = common.glowSpread
    return {
      isRect: !!e.isRect,
      cx: e.cx,
      cy: e.cy,
      hw: e.hw,
      hh: e.hh ?? e.hw,
      minHalf: Math.min(e.hw, e.hh ?? e.hw),
      cornerRadius: e.cornerRadius ?? 0,
      depth,
      invSigma: depth > 0 ? 1 / (depth * Math.SQRT2) : 1e6,
      dome,
      dirX: Math.cos(v),
      dirY: Math.sin(v),
      glowStrength,
      glowExponent: common.glowExponent,
      edgeStrength: common.edgeStrength,
      edgeWidth: common.edgeWidth,
      edgeExponent: common.edgeExponent,
      hasSpecular: glowStrength > 0 || common.edgeStrength > 0,
      spreadThreshold: glowStrength > 0 ? (1 - glowSpread) * Math.SQRT2 : 0,
      spreadRange: glowStrength > 0 ? glowSpread * Math.SQRT2 : 0,
    }
  })

  for (let e = 0; e < f; e++) {
    for (let r = 0; r < p; r++) {
      const n = (e * p + r) * 4
      const ox = ((r + 0.5) / p) * bboxW
      const iy = ((e + 0.5) / f) * bboxH
      D[n] = 128
      D[n + 1] = 128
      D[n + 2] = 128
      D[n + 3] = 255
      for (const reg of R) {
        const h = ox - reg.cx
        const m = iy - reg.cy
        if (Math.abs(h) > reg.hw + reg.depth || Math.abs(m) > reg.hh + reg.depth)
          continue
        let dist: number
        let ax: number
        let ay: number
        if (reg.isRect) {
          const i2 = Math.abs(h) - reg.hw + reg.cornerRadius
          const l2 = Math.abs(m) - reg.hh + reg.cornerRadius
          const u2 = Math.max(i2, 0)
          const s2 = Math.max(l2, 0)
          const c2 = Math.sqrt(u2 * u2 + s2 * s2)
          dist = c2 + Math.min(Math.max(i2, l2), 0) - reg.cornerRadius
          if (dist >= 0) continue
          let nX: number
          let nY: number
          if (i2 > 0 || l2 > 0) {
            nX = (u2 / Math.max(c2, 1e-6)) * Math.sign(h)
            nY = (s2 / Math.max(c2, 1e-6)) * Math.sign(m)
          } else if (i2 > l2) {
            nX = Math.sign(h)
            nY = 0
          } else {
            nX = 0
            nY = Math.sign(m)
          }
          const d2 =
            reg.minHalf > 0
              ? Math.max(0, Math.min(1, (reg.minHalf + dist) / reg.minHalf))
              : 0
          ax = nX * d2
          ay = nY * d2
        } else {
          dist = Math.sqrt(h * h + m * m) - reg.hw
          if (dist >= 0) continue
          ax = Math.max(-1, Math.min(1, h / reg.hw))
          ay = Math.max(-1, Math.min(1, m / reg.hw))
        }
        let ux = ax
        let uy = ay
        if (reg.dome && !reg.isRect) {
          const t = Math.sqrt(h * h + m * m)
          if (t > 0.001) {
            const a2 = domeGradient(t, reg.dome.Rx, reg.dome.scaleX)
            ux = (h / t) * a2
            uy = (m / t) * a2
          }
        }
        const ff = dist + reg.depth
        const x = 0.5 * (1 + erf(ff * reg.invSigma))
        D[n] = Math.round(Math.max(0, Math.min(255, (0.5 - 0.5 * ux * x) * 255)))
        D[n + 1] = Math.round(Math.max(0, Math.min(255, (0.5 - 0.5 * uy * x) * 255)))
        if (reg.hasSpecular) {
          const proj = Math.abs(ax * reg.dirX + ay * reg.dirY)
          let i3 = 0
          if (reg.glowStrength > 0) {
            const t =
              reg.spreadRange > 0.001
                ? Math.min(1, Math.max(0, proj - reg.spreadThreshold) / reg.spreadRange)
                : 0
            i3 += reg.glowStrength * Math.pow(t, reg.glowExponent) * x
          }
          if (reg.edgeStrength > 0) {
            const a3 = dist < 0 ? Math.max(0, 1 + dist / reg.edgeWidth) : 0
            i3 += reg.edgeStrength * a3 * Math.pow(proj, reg.edgeExponent)
          }
          D[n + 2] = Math.round(Math.max(0, Math.min(255, 127 * Math.min(1, i3) + 128)))
        } else D[n + 2] = 128
      }
    }
  }
  ctx.putImageData(img, 0, 0)
}

// ----- Renderer --------------------------------------------------------------

/** Per-frame uniforms for the lens program. All px values in device pixels. */
export interface RefractionFrame {
  containerW: number
  blurAmount: number
  chromaAmount: number
  specularStrength: number
  adaptStrength: number
  specLumaLow: number
  specLumaHigh: number
  /** bbox normalised (x, y, w, h), y=0 top. */
  bbox: [number, number, number, number]
  bboxSize: [number, number]
  /** up to 3 circles: [cx, cy, radius] in bbox device-px. */
  circles: Array<[number, number, number]>
  /** per-circle press scale. */
  scale: [number, number, number]
  scaleX: number[]
  scaleY: number[]
  /** [cx, cy, w, h, radius] in bbox device-px, or null. */
  bar: [number, number, number, number, number] | null
  barScaleX: number
  barScaleY: number
}

export interface RefractionRenderer {
  updateMap(src: TexImageSource): void
  render(source: TexImageSource, w: number, h: number, f: RefractionFrame): void
  dispose(): void
}

export function createRefractionRenderer(
  canvas: HTMLCanvasElement,
): RefractionRenderer | null {
  const gl = canvas.getContext("webgl", {
    premultipliedAlpha: false,
    alpha: false,
    antialias: true,
  })
  if (!gl) return null
  gl.getExtension("OES_standard_derivatives") // fwidth() in the lens shader

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s) || "shader compile failed")
    return s
  }
  const link = (vs: WebGLShader, fs: WebGLShader) => {
    const p = gl.createProgram()!
    gl.attachShader(p, vs)
    gl.attachShader(p, fs)
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(p) || "program link failed")
    return p
  }

  const vShared = compile(gl.VERTEX_SHADER, VERT)
  const lensProg = link(vShared, compile(gl.FRAGMENT_SHADER, LENS))
  const blurProg = link(vShared, compile(gl.FRAGMENT_SHADER, BLUR))
  const MAX = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number

  const buf = gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  )
  const lensPos = gl.getAttribLocation(lensProg, "a_pos")
  const blurPos = gl.getAttribLocation(blurProg, "a_pos")
  const draw = (loc: number) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }

  const mkTex = () => {
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return t
  }
  const videoTex = mkTex()
  const mapTex = mkTex()
  const blurA = mkTex()
  const blurB = mkTex()
  const fboA = gl.createFramebuffer()!
  const fboB = gl.createFramebuffer()!
  let blurW = 0
  let blurH = 0

  const U: Record<string, WebGLUniformLocation | null> = {}
  for (const name of [
    "u_video", "u_map", "u_blurred", "u_baseScale", "u_ratioX", "u_ratioY",
    "u_chromaAmount", "u_specStrength", "u_adaptStrength", "u_specLumaLow",
    "u_specLumaHigh", "u_hasBlur", "u_bbox", "u_scale", "u_bar", "u_barRadius",
    "u_barBaseScale", "u_barRatioX", "u_barRatioY", "u_bboxSize",
  ])
    U[name] = gl.getUniformLocation(lensProg, name)
  const circleLocs = [0, 1, 2].map((i) =>
    gl.getUniformLocation(lensProg, `u_circles[${i}]`),
  )
  const Ub = {
    source: gl.getUniformLocation(blurProg, "u_source"),
    dir: gl.getUniformLocation(blurProg, "u_dir"),
  }

  gl.useProgram(lensProg)
  gl.uniform1i(U.u_video, 0)
  gl.uniform1i(U.u_map, 1)
  gl.uniform1i(U.u_blurred, 2)

  let cw = 0
  let ch = 0
  let disposed = false

  return {
    updateMap(src) {
      if (disposed) return
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, mapTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
    },
    render(source, W, H, f) {
      if (disposed) return
      const tw = Math.min(W, MAX)
      const th = Math.min(H, MAX)
      if (tw !== cw || th !== ch) {
        cw = tw
        ch = th
        canvas.width = tw
        canvas.height = th
      }
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, videoTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)

      const hasBlur = f.blurAmount > 0.001
      if (hasBlur) {
        const bw = cw || 1
        const bh = ch || 1
        if (bw !== blurW || bh !== blurH) {
          blurW = bw
          blurH = bh
          for (const [tex, fbo] of [[blurA, fboA], [blurB, fboB]] as const) {
            gl.bindTexture(gl.TEXTURE_2D, tex)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
          }
        }
        const amt = (f.blurAmount * (cw / (f.containerW || cw))) / 2
        gl.useProgram(blurProg)
        gl.uniform1i(Ub.source, 0)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboA)
        gl.viewport(0, 0, blurW, blurH)
        gl.uniform2f(Ub.dir, amt / cw, 0)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, videoTex)
        draw(blurPos)
        gl.bindFramebuffer(gl.FRAMEBUFFER, fboB)
        gl.uniform2f(Ub.dir, 0, amt / ch)
        gl.bindTexture(gl.TEXTURE_2D, blurA)
        draw(blurPos)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      }

      gl.viewport(0, 0, cw, ch)
      gl.useProgram(lensProg)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, hasBlur ? blurB : videoTex)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, mapTex)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, videoTex)

      const base = new Float32Array(3)
      const rx = new Float32Array(3)
      const ry = new Float32Array(3)
      for (let i = 0; i < 3; i++) {
        const sx = f.scaleX[i] ?? 0
        const sy = f.scaleY[i] ?? 0
        const r = Math.max(sx, sy)
        base[i] = r
        rx[i] = r > 0 ? sx / r : 0
        ry[i] = r > 0 ? sy / r : 0
      }
      gl.uniform1fv(U.u_baseScale, base)
      gl.uniform1fv(U.u_ratioX, rx)
      gl.uniform1fv(U.u_ratioY, ry)
      gl.uniform1f(U.u_chromaAmount, f.chromaAmount)
      gl.uniform1f(U.u_specStrength, f.specularStrength)
      gl.uniform1f(U.u_adaptStrength, f.adaptStrength)
      gl.uniform1f(U.u_specLumaLow, f.specLumaLow)
      gl.uniform1f(U.u_specLumaHigh, f.specLumaHigh)
      gl.uniform1f(U.u_hasBlur, hasBlur ? 1 : 0)
      gl.uniform4f(U.u_bbox, f.bbox[0], f.bbox[1], f.bbox[2], f.bbox[3])
      for (let i = 0; i < 3; i++) {
        const c = f.circles[i] ?? [0, 0, 0]
        gl.uniform3f(circleLocs[i], c[0], c[1], c[2])
      }
      gl.uniform1fv(
        U.u_scale,
        new Float32Array([f.scale[0] ?? 1, f.scale[1] ?? 1, f.scale[2] ?? 1]),
      )
      if (f.bar) {
        gl.uniform4f(U.u_bar, f.bar[0], f.bar[1], f.bar[2], f.bar[3])
        gl.uniform1f(U.u_barRadius, f.bar[4])
        const e = Math.max(f.barScaleX, f.barScaleY)
        gl.uniform1f(U.u_barBaseScale, e)
        gl.uniform1f(U.u_barRatioX, e > 0 ? f.barScaleX / e : 0)
        gl.uniform1f(U.u_barRatioY, e > 0 ? f.barScaleY / e : 0)
      } else {
        gl.uniform4f(U.u_bar, 0, 0, 0, 0)
        gl.uniform1f(U.u_barRadius, 0)
        gl.uniform1f(U.u_barBaseScale, 0)
        gl.uniform1f(U.u_barRatioX, 0)
        gl.uniform1f(U.u_barRatioY, 0)
      }
      gl.uniform2f(U.u_bboxSize, f.bboxSize[0], f.bboxSize[1])
      draw(lensPos)
    },
    dispose() {
      disposed = true
      gl.deleteProgram(lensProg)
      gl.deleteProgram(blurProg)
      gl.deleteTexture(videoTex)
      gl.deleteTexture(mapTex)
      gl.deleteTexture(blurA)
      gl.deleteTexture(blurB)
      gl.deleteFramebuffer(fboA)
      gl.deleteFramebuffer(fboB)
      gl.deleteBuffer(buf)
    },
  }
}
