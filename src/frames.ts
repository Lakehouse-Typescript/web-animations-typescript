import { easing, interval, type EasingFunction } from "./easing.js"
import type { SampleContext, Style } from "./values.js"
import { propertyName, defaultValue, interpolate } from "./interpolation.js"
export { propertyName, interpolate } from "./interpolation.js"

export interface Keyframe {
  offset?: number | null
  easing?: string
  composite?: string
  [name: string]: string | number | undefined | null
}
export interface PropertyIndexedKeyframes {
  [name: string]: string | number | null | readonly (string | number | null)[] | undefined
}
export type Keyframes = readonly Keyframe[] | PropertyIndexedKeyframes
export interface ComputedKeyframe extends Keyframe {
  computedOffset: number
  offset: number | null
  easing: string
  composite: string
}
const meta = new Set(["offset", "computedOffset", "easing", "composite"])
const array = (v: PropertyIndexedKeyframes[string]) => (v === undefined ? [] : Array.isArray(v) ? v : [v])
function indexed(input: PropertyIndexedKeyframes): Keyframe[] {
  const frames = new Map<number, Keyframe>()
  for (const [key, value] of Object.entries(input)) {
    if (meta.has(key)) continue
    const values = array(value)
    for (const [i, item] of values.entries()) {
      const offset = values.length === 1 ? 1 : i / (values.length - 1)
      let frame = frames.get(offset)
      if (!frame) {
        frame = Object.create(null) as Keyframe
        frames.set(offset, frame)
      }
      frame[key] = item
    }
  }
  const offsets = array(input.offset),
    easings = array(input.easing),
    composites = array(input.composite)
  return [...frames.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, frame], i) => {
      if (offsets[i] != null) frame.offset = Number(offsets[i])
      if (easings.length) frame.easing = String(easings[i % easings.length])
      if (composites.length) frame.composite = String(composites[i % composites.length])
      return frame
    })
}
export function normalizeKeyframes(input: Keyframes, defaultEasing = "linear"): ComputedKeyframe[] {
  return prepare(input, defaultEasing).frames
}
function prepare(input: Keyframes, defaultEasing: string) {
  const frames: readonly Keyframe[] = Array.isArray(input)
    ? input
    : indexed(input as PropertyIndexedKeyframes)
  // A CSS animation often shares the same long linear() curve across every
  // keyframe. Parse each distinct curve once per effect, including validation.
  const curves = new Map<string, EasingFunction>()
  let previous = 0
  const output = frames.map((frame, i) => {
    const offset = frame.offset == null ? null : Number(frame.offset)
    if (offset !== null && !(offset >= previous && offset <= 1))
      throw new TypeError("Keyframe offsets must be ordered and in [0, 1]")
    if (offset !== null) previous = offset
    const computedOffset = offset ?? (i === frames.length - 1 ? 1 : i === 0 ? 0 : NaN)
    const copy: ComputedKeyframe = {
      offset,
      computedOffset,
      easing: frame.easing ?? defaultEasing,
      composite: frame.composite ?? "auto",
    }
    if (!curves.has(copy.easing)) curves.set(copy.easing, easing(copy.easing))
    for (const [key, v] of Object.entries(frame)) {
      if (meta.has(key) || key === "__proto__" || v == null) continue
      copy[key] = String(v)
    }
    return copy
  })
  let left = 0
  for (let i = 1; i < output.length; i++) {
    const end = output[i].computedOffset
    if (Number.isNaN(end)) continue
    const start = output[left].computedOffset
    for (let j = left + 1; j < i; j++)
      output[j].computedOffset = start + ((end - start) * (j - left)) / (i - left)
    left = i
  }
  return { frames: output, curves }
}
interface Stop {
  offset: number
  ease: EasingFunction
  value?: string
}
export function compile(input: Keyframes, defaultEasing = "linear") {
  const { frames, curves } = prepare(input, defaultEasing)
  const tracks = new Map<string, Stop[]>()
  const fallback = curves.get(defaultEasing) ?? easing(defaultEasing)
  for (const frame of frames) {
    const ease = curves.get(frame.easing)!
    for (const [property, value] of Object.entries(frame)) {
      if (meta.has(property) || value === null || value === undefined) continue
      const name = propertyName(property)
      let stops = tracks.get(name)
      if (!stops) {
        stops = []
        tracks.set(name, stops)
      }
      stops.push({ offset: frame.computedOffset, ease, value: String(value) })
    }
  }
  for (const stops of tracks.values()) {
    if (stops[0].offset > 0) stops.unshift({ offset: 0, ease: fallback })
    if (stops.at(-1)!.offset < 1) stops.push({ offset: 1, ease: fallback })
  }
  function sample(progress: number, before: boolean, base: Style = {}, context: SampleContext = {}) {
    const result: Record<string, string> = {}
    for (const [name, stops] of tracks) {
      const i = interval(stops, progress)
      const x = stops[i],
        y = stops[i + 1]
      const span = y.offset - x.offset
      const fraction = span === 0 ? (progress >= y.offset ? 1 : 0) : (progress - x.offset) / span
      const underlying = base[name] ?? defaultValue(name)
      function value(stop: Stop) {
        const raw = stop.value ?? underlying
        const v = context.resolve ? (context.resolve(raw, name) ?? underlying) : raw
        return v.toLowerCase() === "currentcolor" ? (base.color ?? "black") : v
      }
      result[name] = interpolate(name, value(x), value(y), x.ease(fraction, before), context)
    }
    return result
  }
  return { frames, sample }
}
