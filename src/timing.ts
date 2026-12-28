import { easing, type EasingFunction } from "./easing.js"

export type PlaybackDirection = "normal" | "reverse" | "alternate" | "alternate-reverse"
export type FillMode = "none" | "forwards" | "backwards" | "both" | "auto"
export interface EffectTiming {
  duration?: number | "auto"
  delay?: number
  endDelay?: number
  iterationStart?: number
  iterations?: number
  easing?: string
  direction?: PlaybackDirection
  fill?: FillMode
}
export interface AnimationOptions extends EffectTiming {
  id?: string
  playbackRate?: number
  /** CSS animations ease each pair of keyframes independently. */
  keyframeEasing?: string
  animationName?: string
  playState?: "running" | "paused"
}
export interface ComputedTiming extends Required<EffectTiming> {
  duration: number
  localTime: number | null
  endTime: number
  activeDuration: number
  progress: number | null
  currentIteration: number | null
}
type Timing = Required<EffectTiming>
const defaults: Timing = {
  duration: "auto",
  delay: 0,
  endDelay: 0,
  iterationStart: 0,
  iterations: 1,
  easing: "linear",
  direction: "normal",
  fill: "auto",
}
export function normalizeTiming(input: EffectTiming, base: Timing = defaults) {
  const timing = { ...base }
  for (const name of Object.keys(defaults) as (keyof Timing)[])
    if (input[name] !== undefined) Object.assign(timing, { [name]: input[name] })
  const { duration, iterations, iterationStart, direction, fill, delay, endDelay } = timing
  if (duration !== "auto" && (!(duration >= 0) || typeof duration !== "number"))
    throw new TypeError("Invalid animation duration")
  if (
    typeof iterations !== "number" ||
    !(iterations >= 0) ||
    iterationStart < 0 ||
    ![iterationStart, delay, endDelay].every(Number.isFinite)
  )
    throw new TypeError("Invalid iteration count, start or delay")
  if (!["normal", "reverse", "alternate", "alternate-reverse"].includes(direction))
    throw new TypeError("Invalid playback direction")
  if (!["none", "auto", "forwards", "backwards", "both"].includes(fill))
    throw new TypeError("Invalid fill mode")
  const durationMs = duration === "auto" ? 0 : duration
  const activeDuration = durationMs && iterations ? durationMs * iterations : 0
  const endTime = Math.max(0, delay + activeDuration + endDelay)
  return { timing, duration: durationMs, endTime, activeDuration, ease: easing(timing.easing) }
}

interface NormalizedTiming {
  timing: Timing
  duration: number
  endTime: number
  activeDuration: number
  ease: EasingFunction
}

export function computeTiming(normalized: NormalizedTiming, localTime: number | null, playbackRate: number) {
  const { timing, duration, endTime, activeDuration, ease } = normalized
  const { delay, iterations, iterationStart, direction } = timing
  const fill = timing.fill === "auto" ? "none" : timing.fill
  const computed: ComputedTiming = {
    ...timing,
    duration,
    fill,
    activeDuration,
    endTime,
    localTime,
    currentIteration: null,
    progress: null,
  }
  if (localTime === null) return { computed, before: false }
  const start = Math.max(0, Math.min(delay, endTime))
  const finish = Math.max(0, Math.min(delay + activeDuration, endTime))
  const before = localTime < start || (localTime === start && playbackRate < 0)
  const after = localTime > finish || (localTime === finish && playbackRate >= 0)
  if (
    (before && fill !== "both" && fill !== "backwards") ||
    (after && fill !== "both" && fill !== "forwards")
  )
    return { computed, before: false }
  const active = before
    ? Math.max(0, localTime - delay)
    : Math.max(0, Math.min(localTime - delay, activeDuration))
  const overall = iterationStart + (duration === 0 ? (before ? 0 : iterations) : active / duration)
  let simple = overall === Infinity ? iterationStart % 1 : overall % 1
  // The last instant belongs to the preceding iteration, even with forwards fill.
  if (simple === 0 && active === activeDuration && !before && iterations !== 0) simple = 1
  const iteration = after && iterations === Infinity ? Infinity : Math.floor(overall) - (simple === 1 ? 1 : 0)
  const reverse =
    direction === "reverse" ||
    (direction === "alternate" && iteration % 2 === 1) ||
    (direction === "alternate-reverse" && iteration % 2 === 0)
  const boundary = (before && !reverse) || (after && reverse)
  computed.currentIteration = iteration
  computed.progress = ease(reverse ? 1 - simple : simple, boundary)
  return { computed, before: boundary }
}

export function timingAt(
  time: number | null,
  options: EffectTiming | number = {},
  playbackRate = 1,
): ComputedTiming {
  return computeTiming(
    normalizeTiming(typeof options === "number" ? { duration: options } : options),
    time,
    playbackRate,
  ).computed
}
