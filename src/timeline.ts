import { compile, type Keyframes } from "./frames.js"
import { computeTiming, normalizeTiming, type AnimationOptions, type EffectTiming } from "./timing.js"
import type { SampleContext, Style } from "./values.js"

export type PlayState = "idle" | "running" | "paused" | "finished"
function finite(value: number) {
  if (!Number.isFinite(value)) throw new TypeError("Expected a finite number")
  return value
}
function invalid(message: string) {
  const error = new Error(message)
  error.name = "InvalidStateError"
  return error
}
export class KeyframeEffect<T, Target extends T = T> {
  #normalized: ReturnType<typeof normalizeTiming>
  #compiled: ReturnType<typeof compile>
  #easing: string
  readonly #animation: Animation<T>
  constructor(
    readonly target: Target,
    input: Keyframes,
    options: AnimationOptions,
    animation: Animation<T>,
  ) {
    this.#animation = animation
    this.#normalized = normalizeTiming(options)
    this.#easing = options.keyframeEasing ?? "linear"
    this.#compiled = compile(input, this.#easing)
  }
  get endTime() {
    return this.#normalized.endTime
  }
  getTiming() {
    return { ...this.#normalized.timing }
  }
  getComputedTiming() {
    return this.#timing(this.#animation.currentTime).computed
  }
  updateTiming(options: EffectTiming = {}) {
    this.#normalized = normalizeTiming(options, this.#normalized.timing)
    this.#animation.timeline.changed()
  }
  getKeyframes() {
    return this.#compiled.frames.map((frame) => ({ ...frame }))
  }
  setKeyframes(input: Keyframes, keyframeEasing = this.#easing) {
    this.#compiled = compile(input, keyframeEasing)
    this.#easing = keyframeEasing
    this.#animation.timeline.changed()
  }
  #timing(time: number | null) {
    return computeTiming(this.#normalized, time, this.#animation.playbackRate)
  }
  sample(time: number | null, base: Style = {}, context: SampleContext = {}) {
    const { computed, before } = this.#timing(time)
    return computed.progress === null ? {} : this.#compiled.sample(computed.progress, before, base, context)
  }
}
export class Animation<T, Target extends T = T> {
  readonly effect: KeyframeEffect<T, Target>
  readonly animationName?: string
  readonly pending = false
  id: string
  #rate: number
  #start: number | null = null
  #hold: number | null = null
  constructor(
    readonly timeline: Timeline<T>,
    target: Target,
    frames: Keyframes,
    options: AnimationOptions = {},
  ) {
    this.effect = new KeyframeEffect(target, frames, options, this)
    this.#rate = finite(options.playbackRate ?? 1)
    this.animationName = options.animationName
    this.id = options.id ?? ""
  }
  get startTime() {
    return this.#start
  }
  set startTime(time: number | null) {
    if (time === null) {
      this.#hold = this.currentTime
      this.#start = null
    } else {
      this.#start = finite(time)
      if (this.#rate) this.#hold = null
      else this.#hold ??= 0
    }
    this.#notify()
  }
  get playbackRate() {
    return this.#rate
  }
  set playbackRate(value: number) {
    const time = this.currentTime
    this.#rate = finite(value)
    if (time !== null) this.#position(time, this.#start !== null)
    this.#notify()
  }
  updatePlaybackRate(rate: number) {
    this.playbackRate = rate
  }
  seek(time: number) {
    this.currentTime = time
  }
  get currentTime(): number | null {
    if (this.#hold !== null) return this.#hold
    if (this.#start === null) return null
    const local = (this.timeline.currentTime - this.#start) * this.#rate
    return this.#rate < 0 ? Math.max(0, local) : Math.min(local, this.effect.endTime)
  }
  set currentTime(time: number | null) {
    if (time === null) {
      if (this.currentTime !== null) throw new TypeError("A resolved current time cannot become null")
      return
    }
    this.#position(finite(time), this.#start !== null)
    this.#notify()
  }
  get playState(): PlayState {
    const time = this.currentTime
    if (time === null) return "idle"
    if (this.#start === null) return "paused"
    if ((this.#rate > 0 && time >= this.effect.endTime) || (this.#rate < 0 && time <= 0)) return "finished"
    return "running"
  }
  #position(time: number, playing: boolean) {
    this.#hold = playing && this.#rate !== 0 ? null : time
    this.#start = playing ? this.timeline.currentTime - (this.#rate ? time / this.#rate : 0) : null
  }
  #notify() {
    this.timeline.changed(this)
  }
  #initial() {
    if (this.#rate >= 0) return 0
    if (this.effect.endTime === Infinity)
      throw invalid("A reverse animation needs a finite end or a current time")
    return this.effect.endTime
  }
  play() {
    let time = this.currentTime
    if (
      time === null ||
      (this.#rate > 0 && (time < 0 || time >= this.effect.endTime)) ||
      (this.#rate < 0 && (time <= 0 || time > this.effect.endTime))
    )
      time = this.#initial()
    this.#position(time, true)
    this.#notify()
  }
  pause() {
    this.#position(this.currentTime ?? this.#initial(), false)
    this.#notify()
  }
  reverse() {
    if (!this.#rate) throw invalid("Reverse requires a nonzero playback rate")
    const time = this.currentTime,
      rate = this.#rate
    this.#rate = -rate
    try {
      const restart =
        time === null ||
        (this.#rate < 0 && (time <= 0 || time > this.effect.endTime)) ||
        (this.#rate > 0 && (time < 0 || time >= this.effect.endTime))
      this.#position(restart ? this.#initial() : time, true)
    } catch (error) {
      this.#rate = rate
      throw error
    }
    this.#notify()
  }
  finish() {
    if (!this.#rate || (this.#rate > 0 && this.effect.endTime === Infinity))
      throw invalid("Animation has no finite playback endpoint")
    this.#position(this.#rate > 0 ? this.effect.endTime : 0, true)
    this.#notify()
  }
  cancel() {
    this.#hold = this.#start = null
    this.#notify()
  }
  sample(base: Style = {}, context: SampleContext = {}) {
    return this.effect.sample(this.currentTime, base, context)
  }
}

export class Timeline<T = unknown> {
  #time = 0
  readonly #animations = new Set<Animation<T>>()
  readonly #invalidate: () => void
  constructor(invalidate: () => void = () => {}) {
    this.#invalidate = invalidate
  }
  get currentTime() {
    return this.#time
  }
  set currentTime(time: number) {
    this.seek(time)
  }
  seek(time: number) {
    if (this.#time === time) return
    this.#time = finite(time)
    this.changed()
  }
  advance(delta: number) {
    this.seek(this.#time + finite(delta))
  }
  animate<Target extends T>(
    target: Target,
    frames: Keyframes,
    options: AnimationOptions | number = {},
  ) {
    const animation = new Animation<T, Target>(
      this,
      target,
      frames,
      typeof options === "number" ? { duration: options } : options,
    )
    if (typeof options === "object" && options.playState === "paused") animation.pause()
    else animation.play()
    return animation
  }
  changed(animation?: Animation<T>) {
    if (animation) {
      if (animation.playState === "idle") this.#animations.delete(animation)
      else this.#animations.add(animation)
    }
    this.#invalidate()
  }
  /** Passing undefined selects every target on the timeline. */
  getAnimations<Target extends T>(target: Target): Animation<T, undefined extends Target ? T : Target>[]
  getAnimations(target?: T): Animation<T>[]
  getAnimations(target?: T) {
    return [...this.#animations].filter(
      (a) =>
        (target === undefined || a.effect.target === target) &&
        (a.playState !== "finished" || a.effect.getComputedTiming().progress !== null),
    )
  }
  sample(target: T, base: Style = {}, context: SampleContext = {}) {
    const result = { ...base }
    for (const a of this.#animations)
      if (a.effect.target === target) Object.assign(result, a.sample(result, context))
    return result
  }
}
