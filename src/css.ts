import { list, parse, type ChildNode } from "postcss"
import type { Keyframe } from "./frames.js"
import type { AnimationOptions, FillMode, PlaybackDirection } from "./timing.js"
import type { Style } from "./values.js"
import { easing } from "./easing.js"

export interface CSSAnimation extends AnimationOptions {
  animationName: string
  playState: "running" | "paused"
  keyframeEasing: string
}
export interface RuleConditions {
  media?: (query: string) => boolean
  supports?: (condition: string) => boolean
}
function unquote(value: string) {
  return /^(['"]).*\1$/.test(value) ? value.slice(1, -1) : value
}
function percentage(input: string) {
  const value = input.trim().toLowerCase()
  if (value === "from") return 0
  if (value === "to") return 1
  return /^(?:\d+|\d*\.\d+)%$/.test(value) ? parseFloat(value) / 100 : NaN
}
/** Collect applicable @keyframes rules in source order, merging repeated offsets. */
export function parseKeyframes(css: string, conditions: RuleConditions = {}) {
  const result = new Map<string, Keyframe[]>()
  function visit(nodes: ChildNode[], depth: number) {
    if (depth > 48) return
    for (const rule of nodes) {
      if (rule.type !== "atrule" || !rule.nodes) continue
      const name = rule.name.toLowerCase()
      if (
        name === "layer" ||
        (name === "media" && (conditions.media?.(rule.params) ?? true)) ||
        (name === "supports" && (conditions.supports?.(rule.params) ?? true))
      ) {
        visit(rule.nodes, depth + 1)
        continue
      }
      if (name !== "keyframes" && name !== "-webkit-keyframes") continue
      const frames = new Map<number, Keyframe>()
      for (const block of rule.nodes) {
        if (block.type !== "rule") continue
        const offsets = list.comma(block.selector).map(percentage)
        if (!offsets.every((t) => t >= 0 && t <= 1)) continue
        for (const offset of offsets) {
          const frame = frames.get(offset) ?? { offset }
          for (const decl of block.nodes) {
            if (decl.type !== "decl" || decl.important) continue
            const prop = decl.prop.startsWith("--") ? decl.prop : decl.prop.toLowerCase()
            if (prop === "animation-timing-function") frame.easing = decl.value
            else if (
              !/^animation(?:-|$)/.test(prop) &&
              !["offset", "easing", "composite", "__proto__"].includes(prop)
            )
              frame[prop] = decl.value
          }
          frames.set(offset, frame)
        }
      }
      result.set(
        unquote(rule.params.trim()),
        [...frames.values()].sort((a, b) => a.offset! - b.offset!),
      )
    }
  }
  let nodes: ChildNode[]
  try {
    nodes = parse(css).nodes
  } catch {
    return result
  }
  visit(nodes, 0)
  return result
}
const time = /^[+-]?(?:\d+|\d*\.\d+)(?:ms|s)$/i
const iterations = /^(?:\d+|\d*\.\d+|infinite)$/
const directions = /^(?:normal|alternate|reverse|alternate-reverse)$/
const fills = /^(?:forwards|backwards|both|none)$/
const easings =
  /^(?:linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|(?:linear|steps|cubic-bezier)\(.*\))$/s
const states = /^(?:paused|running)$/
function ms(input: string) {
  return parseFloat(input) * (input.toLowerCase().endsWith("ms") ? 1 : 1000)
}
function one(input: string) {
  const values: Record<string, string> = {}
  for (const token of list.space(input)) {
    const v = token.toLowerCase()
    if (time.test(v) && values.delay === undefined)
      values[values.duration === undefined ? "duration" : "delay"] = v
    else if (easings.test(v) && !values.easing) values.easing = v
    else if (iterations.test(v) && !values.iterations) values.iterations = v
    else if (directions.test(v) && !values.direction) values.direction = v
    else if (fills.test(v) && !values.fill) values.fill = v
    else if (states.test(v) && !values.state) values.state = v
    else if (values.name === undefined) values.name = token
    else throw new TypeError("Invalid animation shorthand: " + input)
  }
  return values
}
/** Accept an animation shorthand or computed CSS longhands. */
export function parseAnimations(style: Style | string): CSSAnimation[] {
  const s: Style = typeof style === "string" ? { animation: style } : style
  const shorthands = s.animation ? list.comma(s.animation).map(one) : []
  const names = s["animation-name"]
    ? list.comma(s["animation-name"])
    : shorthands.map((item) => item.name ?? "none")
  const result: CSSAnimation[] = []
  for (const [index, raw] of names.entries()) {
    if (raw.toLowerCase() === "none") continue
    const shorthand = shorthands[index % shorthands.length]
    function get(prop: string, key: string, fallback: string) {
      const value = s["animation-" + prop] ?? (prop === "delay" ? s["animation-delay-start"] : undefined)
      const values = value ? list.comma(value) : []
      return (values[index % values.length] ?? shorthand?.[key] ?? fallback).trim().toLowerCase()
    }
    const duration = get("duration", "duration", "0s")
    const delay = get("delay", "delay", "0s")
    const count = get("iteration-count", "iterations", "1")
    const fill = get("fill-mode", "fill", "none")
    const direction = get("direction", "direction", "normal")
    const keyframeEasing = get("timing-function", "easing", "ease")
    const state = get("play-state", "state", "running")
    if (
      !(duration === "auto" || (time.test(duration) && ms(duration) >= 0)) ||
      !time.test(delay) ||
      !iterations.test(count) ||
      !fills.test(fill) ||
      !directions.test(direction) ||
      !states.test(state)
    )
      throw new TypeError("Invalid animation timing")
    easing(keyframeEasing)
    result.push({
      animationName: unquote(raw),
      duration: duration === "auto" ? 0 : ms(duration),
      delay: ms(delay),
      iterations: count === "infinite" ? Infinity : Number(count),
      direction: direction as PlaybackDirection,
      fill: fill as FillMode,
      playState: state as CSSAnimation["playState"],
      keyframeEasing,
    })
  }
  return result
}
