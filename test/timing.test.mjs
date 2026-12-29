import assert from "node:assert/strict"
import test from "node:test"
import { easing, parseAnimations, timingAt, Timeline } from "web-animations-typescript"

const close = (a, b, tolerance = 1e-7) => assert.ok(Math.abs(a - b) < tolerance, a + " is near " + b)
const keyframes = { opacity: [0, 1] }

test("playback and pause preserve local time across arbitrary document seeks", () => {
  const changes = []
  const timeline = new Timeline(() => changes.push(timeline.currentTime))
  timeline.seek(100)
  const a = timeline.animate("badge", keyframes, { id: "reveal", duration: 1000, fill: "both" })
  assert.equal(a.id, "reveal")
  assert.equal(a.startTime, 100)
  timeline.seek(400)
  assert.deepEqual(a.sample(), { opacity: "0.3" })
  a.pause()
  assert.equal(a.startTime, null)
  timeline.advance(1200)
  assert.equal(a.currentTime, 300)
  a.currentTime = 650
  a.play()
  assert.equal(a.startTime, 950)
  timeline.advance(100)
  assert.equal(a.currentTime, 750)
  a.updatePlaybackRate(2)
  timeline.advance(25)
  assert.equal(a.currentTime, 800)
  a.reverse()
  assert.equal(a.playbackRate, -2)
  timeline.advance(150)
  assert.equal(a.currentTime, 500)
  a.finish()
  assert.equal(a.playState, "finished")
  assert.equal(a.currentTime, 0)
  assert.deepEqual(a.sample(), { opacity: "0" })
  a.play()
  assert.equal(a.currentTime, 1000)
  assert.ok(changes.length >= 10)
})

test("cancel removes an animation and saved handles can restart", () => {
  const timeline = new Timeline()
  const a = timeline.animate("a", keyframes, 100)
  a.cancel()
  assert.equal(a.playState, "idle")
  assert.equal(a.currentTime, null)
  assert.equal(a.startTime, null)
  assert.equal(a.effect.getComputedTiming().progress, null)
  assert.deepEqual(timeline.getAnimations(), [])
  assert.deepEqual(a.sample(), {})
  timeline.seek(200)
  a.play()
  assert.equal(a.startTime, 200)
  assert.deepEqual(timeline.getAnimations("a"), [a])
  timeline.seek(400)
  assert.equal(a.playState, "finished")
  assert.deepEqual(timeline.getAnimations(), [])
  timeline.seek(220)
  assert.equal(a.playState, "running")
  assert.deepEqual(timeline.sample("a"), { opacity: "0.2" })
})

test("start time, negative playback and rate zero use a deterministic origin", () => {
  const t = new Timeline(),
    a = t.animate("box", keyframes, { duration: 100, fill: "both", playbackRate: -1 })
  assert.equal(a.currentTime, 100)
  t.advance(30)
  assert.equal(a.currentTime, 70)
  a.playbackRate = 0
  t.advance(100)
  assert.equal(a.currentTime, 70)
  assert.throws(() => a.reverse(), { name: "InvalidStateError" })
  assert.throws(() => a.finish(), { name: "InvalidStateError" })
  a.playbackRate = 1
  a.startTime = 100
  assert.equal(a.currentTime, 30)
  a.startTime = null
  assert.equal(a.playState, "paused")
  assert.throws(() => {
    a.currentTime = null
  }, TypeError)
})

test("effect updates validate atomically and expose independent snapshots", () => {
  const t = new Timeline(),
    a = t.animate("x", keyframes, 100)
  t.seek(50)
  const frames = a.effect.getKeyframes()
  frames[0].opacity = "1"
  assert.equal(a.sample().opacity, "0.5")
  assert.throws(() => a.effect.updateTiming({ duration: -1 }), TypeError)
  assert.throws(() => a.effect.setKeyframes([{ offset: 0.7 }, { offset: 0.2 }]), TypeError)
  assert.equal(a.sample().opacity, "0.5")
  a.effect.updateTiming({ duration: 200 })
  assert.equal(a.sample().opacity, "0.25")
  a.effect.setKeyframes({ opacity: [1, 0] })
  assert.equal(a.sample().opacity, "0.75")
  assert.equal(a.effect.getComputedTiming().currentIteration, 0)
  assert.equal(a.effect.getTiming().duration, 200)
  assert.equal(a.effect.target, "x")
})

test("fill, signed delays and clamped negative end delay", () => {
  for (const [fill, start, end] of [
    ["none", null, null],
    ["backwards", 0, null],
    ["forwards", null, 1],
    ["both", 0, 1],
  ]) {
    const options = { delay: 20, duration: 100, fill, endDelay: 80 }
    assert.equal(timingAt(0, options).progress, start)
    assert.equal(timingAt(70, options).progress, 0.5)
    assert.equal(timingAt(120, options).progress, end)
    assert.equal(timingAt(120, options).endTime, 200)
  }
  assert.equal(timingAt(0, { duration: 100, delay: -25 }).progress, 0.25)
  assert.equal(timingAt(100, { duration: 100, endDelay: -30, fill: "forwards" }).progress, 1)
  assert.equal(timingAt(70, { duration: 100, endDelay: -30, fill: "forwards" }).progress, 0.7)
  assert.equal(timingAt(100, { duration: 100 }, -1).progress, 1)
  assert.equal(timingAt(0, { duration: 100 }, -1).progress, null)
})
test("exact boundaries, fractional iterations, zero duration and infinite playback", () => {
  const timing = { duration: 100, delay: 40, iterations: 2.5, fill: "both" }
  for (const [direction, values] of [
    ["normal", [0, 0.5, 0, 0, 0.5]],
    ["reverse", [1, 0.5, 1, 1, 0.5]],
    ["alternate", [0, 0.5, 1, 0, 0.5]],
    ["alternate-reverse", [1, 0.5, 0, 1, 0.5]],
  ]) {
    assert.deepEqual(
      [40, 90, 140, 240, 290].map((t) => timingAt(t, { ...timing, direction }).progress),
      values,
    )
  }
  assert.equal(timingAt(240, timing).currentIteration, 2)
  assert.equal(timingAt(240, { ...timing, iterations: 2 }).currentIteration, 1)
  assert.equal(timingAt(0, { duration: 0, fill: "both" }).progress, 1)
  assert.equal(timingAt(0, { duration: 0, iterations: 0, fill: "both" }).progress, 0)
  assert.equal(timingAt(0, { duration: 100, iterationStart: 0.75 }).progress, 0.75)
  const endless = new Timeline().animate("x", keyframes, { duration: 20, iterations: Infinity })
  assert.throws(() => endless.finish(), { name: "InvalidStateError" })
  assert.throws(() => endless.reverse(), { name: "InvalidStateError" })
  assert.equal(endless.playbackRate, 1)
  assert.equal(timingAt(1000005, { duration: 20, iterations: Infinity }).progress, 0.25)
})
test("cubic curves, steps and linear stops support boundary-specific easing", () => {
  close(easing("ease")(0.5), 0.8024033876)
  close(easing("cubic-bezier(0.42, 0, .58, 1)")(0.5), 0.5)
  assert.equal(easing("steps(5, start)")(0.4), 0.6)
  assert.equal(easing("steps(5, start)")(0.4, true), 0.4)
  assert.equal(easing("steps(4, jump-none)")(0.5), 2 / 3)
  assert.equal(easing("steps(4, jump-both)")(0.5), 3 / 5)
  assert.equal(easing("step-start")(0, true), 0)
  assert.equal(easing("step-end")(1), 1)
  const ramp = easing("linear(0, 1 25% 75%, 0)")
  close(ramp(0.125), 0.5)
  close(ramp(0.625), 1)
  close(ramp(0.875), 0.5)
  for (const value of ["steps(0)", "steps(1,jump-none)", "cubic-bezier(-1,0,0,0)", "linear(0)", "mystery"])
    assert.throws(() => easing(value), TypeError)
})
test("CSS linear stops accept leading percentages and hold their value across seeks", () => {
  const [options] = parseAnimations("rise 1s linear(0% 25% 0,\n 75% 100% 1) both")
  const t = new Timeline()
  const bar = t.animate("bar", keyframes, options)
  for (const [time, value] of [
    [500, "0.5"],
    [750, "1"],
    [250, "0"],
    [375, "0.25"],
    [1000, "1"],
  ]) {
    t.seek(time)
    assert.equal(bar.sample().opacity, value)
  }
  close(easing("linear(0, 40% .3, 1)")(0.25), 0.1875)
  for (const invalid of ["0% .2 25%", ".5 .5", "0% 1% 2% .5", "50%", "1e999", "1e999% 1"])
    assert.throws(() => easing("linear(0, " + invalid + ", 1)"), TypeError)
})
test("a delayed or reversed animation uses the final stop at an interior jump", () => {
  const options = {
    duration: 1000,
    delay: 1000,
    iterationStart: 0.5,
    fill: "both",
    easing: "linear(0, .2 50%, .6 50%, .8 50%, 1)",
  }
  assert.equal(timingAt(0, options).progress, 0.8)
  assert.equal(timingAt(2000, { ...options, direction: "reverse" }).progress, 0.8)
  const jump = easing("linear(0, .25 0%, .75 100%, 1)")
  assert.equal(jump(0, true), 0)
  assert.equal(jump(0), 0.25)
  assert.equal(jump(1, true), 1)
  assert.equal(jump(-0.25), 0)
  assert.equal(jump(1.25), 1)
})
test("dense easing and property tracks agree during out-of-order seeks", () => {
  const points = Array.from({ length: 1025 }, (_, i) => i % 2)
  const ease = easing("linear(" + points.join(",") + ")")
  const t = new Timeline()
  const bar = t.animate("bar", { opacity: points }, { duration: 1024, fill: "both" })
  for (let i = 0; i < 2048; i++) {
    const time = ((i * 173) % 2048) / 2
    t.seek(time)
    const expected = 1 - Math.abs((time % 2) - 1)
    assert.equal(Number(bar.sample().opacity), expected)
    assert.equal(ease(time / 1024), expected)
  }
})
test("nonfinite timeline changes and malformed options leave the clock intact", () => {
  const t = new Timeline()
  for (const value of [NaN, Infinity, -Infinity]) assert.throws(() => t.seek(value), TypeError)
  assert.equal(t.currentTime, 0)
  for (const options of [
    { duration: -1 },
    { delay: Infinity },
    { iterations: -1 },
    { iterationStart: -1 },
    { fill: "always" },
    { direction: "left" },
  ])
    assert.throws(() => t.animate("x", keyframes, options), TypeError)
  assert.deepEqual(t.getAnimations(), [])
})
test("a paused CSS effect stays still until the caller explicitly plays it", () => {
  const t = new Timeline()
  const a = t.animate("box", keyframes, { duration: 1000, playState: "paused" })
  t.advance(500)
  assert.equal(a.currentTime, 0)
  a.seek(250)
  assert.equal(a.sample().opacity, "0.25")
  a.play()
  t.advance(250)
  assert.equal(a.sample().opacity, "0.5")
})
