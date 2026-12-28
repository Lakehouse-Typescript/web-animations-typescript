import colorNames from "color-name"
export type Style = Readonly<Record<string, string>>
export interface SampleContext {
  /** Resolve CSS variables or inherited keywords against the target. */
  resolve?: (value: string, property: string) => string | undefined
  /** Convert lengths to pixels, using the second argument for percentages. */
  pixels?: (value: string, basis: number) => number
  width?: number
  height?: number
}
export const fmt = (v: number) => String(Number(v.toFixed(7)))
export const clamp = (n: number, max = 1) => Math.max(0, Math.min(max, n))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
const units: Record<string, number> = {
  px: 1,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6,
  in: 96,
  pt: 4 / 3,
  pc: 16,
}
const angles: Record<string, number> = { deg: 1, rad: 180 / Math.PI, grad: 0.9, turn: 360 }
const numeric = /^([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)([a-z]+|%)?$/i
function parse(value: string) {
  const m = numeric.exec(value)
  if (m && Number.isFinite(Number(m[1]))) return { n: Number(m[1]), unit: m[2]?.toLowerCase() ?? "" }
  return undefined
}
export function degrees(value: string) {
  const v = parse(value)
  return !v ? NaN : v.unit ? v.n * angles[v.unit] : v.n
}
export function pixelValue(value: string, ctx: SampleContext, basis: number) {
  const v = parse(value)
  if (v && (Object.hasOwn(units, v.unit) || !v.n)) return v.n ? units[v.unit] * v.n : 0
  if (v?.unit === "%") return (v.n * basis) / 100
  return ctx.pixels?.(value, basis) ?? NaN
}
export function scalar(a: string, b: string, t: number, context: SampleContext) {
  const x = parse(a),
    y = parse(b)
  if (x && y) {
    if (x.unit === y.unit) return fmt(mix(x.n, y.n, t)) + x.unit
    if (!x.unit && !x.n) return fmt(y.n * t) + y.unit
    if (!y.unit && !y.n) return fmt(x.n * (1 - t)) + x.unit
    if (Object.hasOwn(angles, x.unit) && Object.hasOwn(angles, y.unit))
      return fmt(mix(degrees(a), degrees(b), t)) + "deg"
  }
  // Evaluate the affine length at two bases to preserve percentages until layout.
  const p = mix(pixelValue(a, context, 0), pixelValue(b, context, 0), t)
  const pc = mix(pixelValue(a, context, 100), pixelValue(b, context, 100), t) - p
  if (Number.isFinite(p + pc)) {
    if (Math.abs(pc) < 1e-9) return fmt(p) + "px"
    if (Math.abs(p) < 1e-9) return fmt(pc) + "%"
    return "calc(" + fmt(pc) + "% " + (p < 0 ? "- " : "+ ") + fmt(Math.abs(p)) + "px)"
  }
  return undefined
}

function fraction(input: string) {
  return input.endsWith("%") ? parseFloat(input) / 100 : Number(input)
}
export function color(input: string): number[] | undefined {
  const value = input.trim().toLowerCase()
  if (value === "transparent") return [0, 0, 0, 0]
  if (Object.hasOwn(colorNames, value)) return [...colorNames[value as keyof typeof colorNames], 1]
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(value)) {
    const hex = value.length <= 5 ? value.slice(1).replace(/./g, "$&$&") : value.slice(1)
    const n = parseInt(hex.slice(0, 6), 16)
    return [n >> 16, (n >> 8) & 255, n & 255, hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1]
  }
  const m = /^(rgb|hsl)a?\((.*)\)$/.exec(value)
  if (!m) return undefined
  const parts = m[2].trim().split(/\s*[,/]\s*|\s+/)
  if (parts.length < 3 || parts.length > 4) return undefined
  const alpha = clamp(fraction(parts[3] ?? "1"))
  let rgb: number[]
  if (m[1] === "rgb")
    rgb = parts.slice(0, 3).map((s) => clamp(s.endsWith("%") ? fraction(s) * 255 : Number(s), 255))
  else {
    const hue = degrees(parts[0]),
      s = clamp(fraction(parts[1])),
      l = clamp(fraction(parts[2]))
    rgb = [0, 8, 4].map((i) => {
      const k = (((i + hue / 30) % 12) + 12) % 12
      return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
    })
  }
  if (rgb.every(Number.isFinite) && Number.isFinite(alpha)) return [...rgb, alpha]
  return undefined
}
export function mixColor(a: number[], b: number[], t: number) {
  const alpha = mix(a[3], b[3], t)
  const rgb = [0, 1, 2].map((i) =>
    alpha <= 0 ? 0 : Math.round(clamp(mix(a[i] * a[3], b[i] * b[3], t) / alpha, 255)),
  )
  return alpha >= 1
    ? "rgb(" + rgb.join(", ") + ")"
    : "rgba(" + rgb.join(", ") + ", " + fmt(clamp(alpha)) + ")"
}
