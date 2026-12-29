import { list } from "postcss"

export type EasingFunction = (progress: number, before?: boolean) => number
const keywords: Record<string, number[]> = {
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
}
function bezier([x1, y1, x2, y2]: number[]): EasingFunction {
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) throw new TypeError("Bezier x coordinates must be in [0, 1]")
  const point = (t: number, a: number, b: number) => 3 * t * (1 - t) * ((1 - t) * a + t * b) + t * t * t
  return (x) => {
    if (x <= 0) return x * (x1 > 0 ? y1 / x1 : y1 === 0 && x2 > 0 ? y2 / x2 : 0)
    if (x >= 1)
      return 1 + (x - 1) * (x2 < 1 ? (1 - y2) / (1 - x2) : y2 === 1 && x1 < 1 ? (1 - y1) / (1 - x1) : 0)
    // The x curve is monotone. Bisection works at flat tangents as well.
    let lo = 0,
      hi = 1
    for (let i = 0; i < 45; i++) {
      const t = (lo + hi) / 2
      if (point(t, x1, x2) < x) lo = t
      else hi = t
    }
    return point((lo + hi) / 2, y1, y2)
  }
}
function steps(n: number, kind = "end"): EasingFunction {
  const shift = kind === "start" || kind === "jump-start" || kind === "jump-both" ? 1 : 0
  const jumps = n + (kind === "jump-both" ? 1 : kind === "jump-none" ? -1 : 0)
  if (!Number.isSafeInteger(n) || n < 1 || jumps < 1) throw new TypeError("Invalid step count")
  return (progress, before = false) => {
    const value = progress * n
    let i = Math.floor(value) + shift
    if (before && Number.isInteger(value)) i--
    if (progress >= 0) i = Math.max(i, 0)
    if (progress <= 1) i = Math.min(i, jumps)
    return i / jumps
  }
}
const numeric = /^[+-]?(?:\d+|\d*\.\d+)(?:e[+-]?\d+)?$/i

// Keep the two outer intervals for extrapolation. At a jump the last
// coincident stop starts the next interval, including after a backward seek.
export function interval(stops: readonly { offset: number }[], progress: number) {
  let low = 0,
    high = stops.length - 1
  while (high - low > 1) {
    const mid = (low + high) >>> 1
    if (stops[mid].offset <= progress) low = mid
    else high = mid
  }
  return low
}

function linear(source: string): EasingFunction {
  const stops: { offset: number; value: number }[] = []
  let previous = -Infinity
  const parts = list.comma(source)
  for (const [index, part] of parts.entries()) {
    // The one or two percentages form a group on either side of the value.
    const positions = list.space(part)
    const value = positions[0]?.endsWith("%") ? positions.pop() : positions.shift()
    if (!value || !numeric.test(value) || !Number.isFinite(Number(value)) || positions.length > 2)
      throw new TypeError("Invalid linear stop")
    if (!positions.length) positions.push(index === 0 ? "0%" : index === parts.length - 1 ? "100%" : "")
    for (const position of positions) {
      if (
        position &&
        (!position.endsWith("%") ||
          !numeric.test(position.slice(0, -1)) ||
          !Number.isFinite(parseFloat(position)))
      )
        throw new TypeError("Invalid linear stop position")
      const offset = position ? Math.max(previous, parseFloat(position) / 100) : NaN
      if (Number.isFinite(offset)) previous = offset
      stops.push({ offset, value: Number(value) })
    }
  }
  if (stops.length < 2) throw new TypeError("Expected at least two linear stops")
  let left = 0
  for (let right = 1; right < stops.length; right++) {
    if (Number.isNaN(stops[right].offset)) continue
    for (let i = left + 1; i < right; i++)
      stops[i].offset =
        stops[left].offset + ((stops[right].offset - stops[left].offset) * (i - left)) / (right - left)
    left = right
  }
  return (x, before = false) => {
    if (before && x === stops[0].offset) return stops[0].value
    const i = interval(stops, x)
    const a = stops[i],
      b = stops[i + 1]
    if (a.offset === b.offset) return x < a.offset ? a.value : b.value
    if (x === b.offset) return b.value
    return a.value + ((b.value - a.value) * (x - a.offset)) / (b.offset - a.offset)
  }
}

/** Parse once, then reuse the returned timing function across samples. */
export function easing(input: string): EasingFunction {
  const name = input.trim().toLowerCase()
  if (name === "linear") return (x) => x
  if (Object.hasOwn(keywords, name)) return bezier(keywords[name])
  if (name === "step-start" || name === "step-end") return steps(1, name.slice(5))
  const stair = /^steps\(\s*(\d+)\s*(?:,\s*((?:jump-)?(?:start|end)|jump-both|jump-none)\s*)?\)$/.exec(name)
  if (stair) return steps(Number(stair[1]), stair[2])
  if (name.startsWith("linear(") && name.endsWith(")")) return linear(name.slice(7, -1))
  const curve = /^cubic-bezier\((.*)\)$/s.exec(name)
  if (curve) {
    const values = curve[1].split(",").map((s) => s.trim())
    if (values.length === 4 && values.every((v) => numeric.test(v) && Number.isFinite(Number(v))))
      return bezier(values.map(Number))
  }
  throw new TypeError("Invalid easing function: " + input)
}
