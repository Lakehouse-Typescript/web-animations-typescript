import assert from "node:assert/strict"
import test from "node:test"
import {
  Timeline,
  interpolate,
  normalizeKeyframes,
  parseAnimations,
  parseKeyframes,
} from "web-animations-typescript"
test("offset distribution handles sparse keyframes, implicit endpoints and repeated offsets", () => {
  const frames = normalizeKeyframes([
    { opacity: 0 },
    { opacity: 0.2 },
    { offset: 0.6, opacity: 0.6 },
    { opacity: 1 },
  ])
  assert.deepEqual(
    frames.map((f) => f.computedOffset),
    [0, 0.3, 0.6, 1],
  )
  assert.deepEqual(
    normalizeKeyframes({ opacity: [0, 0.5, 1], width: ["0px", "20px", "40px", "60px"] }).map(
      (f) => f.computedOffset,
    ),
    [0, 0.25, 0.5, 0.75, 1],
  )
  const t = new Timeline()
  const a = t.animate(
    "x",
    [{ opacity: 0 }, { offset: 0.5, opacity: 0.2 }, { offset: 0.5, opacity: 0.8 }, { opacity: 1 }],
    100,
  )
  t.seek(50)
  assert.equal(a.sample().opacity, "0.8")
  a.effect.setKeyframes([{ width: "100px" }])
  assert.equal(a.sample({ width: "40px" }).width, "70px")
  a.effect.setKeyframes([{ offset: 0.5, width: "100px" }])
  t.seek(75)
  assert.equal(a.sample({ width: "40px" }).width, "70px")
  assert.throws(() => normalizeKeyframes([{ offset: 2 }]))
  assert.throws(() => normalizeKeyframes([{ offset: NaN }]))
})
test("property keyframes compose against the result of earlier effects", () => {
  const t = new Timeline()
  const target = { id: "card" }
  const a = t.animate(target, { opacity: [0, 1], backgroundColor: ["#000", "#fff"] }, 100)
  t.animate(target, [{ opacity: 1 }], 100)
  t.animate({ id: "card" }, { opacity: [0, 0] }, 100)
  t.seek(50)
  assert.deepEqual(t.sample(target, { color: "blue" }), {
    color: "blue",
    opacity: "0.75",
    "background-color": "rgb(128, 128, 128)",
  })
  assert.equal(t.getAnimations(target).length, 2)
  a.cancel()
  assert.equal(t.sample(target, { opacity: "0.2" }).opacity, "0.6")
})
test("colors use premultiplied alpha and lengths retain a percentage basis", () => {
  assert.equal(interpolate("color", "transparent", "red", 0.5), "rgba(255, 0, 0, 0.5)")
  assert.equal(interpolate("color", "hsl(120deg 100% 50%)", "rgb(0 0 255)", 0.5), "rgb(0, 128, 128)")
  assert.equal(interpolate("backgroundColor", "#ffff", "#00000000", 0.5), "rgba(255, 255, 255, 0.5)")
  assert.equal(interpolate("left", "10px", "50%", 0.5), "calc(25% + 5px)")
  assert.equal(interpolate("width", "1in", "4px", 0.5), "50px")
  assert.equal(
    interpolate("width", "1em", "12px", 0.5, {
      pixels: (s) => (s.endsWith("em") ? parseFloat(s) * 20 : NaN),
    }),
    "16px",
  )
  assert.equal(interpolate("visibility", "hidden", "visible", 0.01), "visible")
  assert.equal(interpolate("--token", "red", "blue", 0.5), "blue")
  assert.equal(interpolate("opacity", 0, 1, 1.3), "1")
  assert.equal(interpolate("opacity", "50%", "1", 0.5), "0.75")
})
test("compatible transforms preserve rotations, per-axis identity and relative lengths", () => {
  assert.equal(
    interpolate("transform", "none", "translateX(80%) rotate(1turn) scale(2)", 0.5),
    "translateX(40%) rotate(0.5turn) scale(1.5)",
  )
  assert.equal(interpolate("transform", "translateX(10px)", "translateY(20px)", 0.5), "translate(5px, 10px)")
  assert.equal(interpolate("transform", "rotate(1turn)", "rotate(0deg)", 0.5), "rotate(180deg)")
  assert.equal(interpolate("transform", "scale(1)", "scale(2, 3)", 0.5), "scale(1.5, 2)")
  assert.equal(
    interpolate("transform", "translateX(10px)", "rotate(90deg)", 0.5),
    "matrix(0.7071068, 0.7071068, -0.7071068, 0.7071068, 5, 0)",
  )
  assert.equal(
    interpolate("transform", "matrix(1,0,0,1,10,20)", "matrix(2,0,0,3,30,40)", 0.5),
    "matrix(1.5, 0, 0, 2, 20, 30)",
  )
})
test("keyframe variable values are resolved at sample time", () => {
  const t = new Timeline()
  const a = t.animate("x", [{ width: "0px" }, { width: "var(--extent)" }], 100)
  t.seek(25)
  for (const extent of [40, 100]) {
    assert.equal(
      a.sample({}, { resolve: (s) => (s === "var(--extent)" ? extent + "px" : s) }).width,
      extent / 4 + "px",
    )
  }
})
test("CSS rules combine offsets in order, respect media and skip important declarations", () => {
  const css =
    "@layer base { @keyframes slide { from, 50% {opacity:0; left:0px} 50% {opacity:.25; left:10px !important; animation-timing-function:ease-in} to {opacity:1;left:100px} } } @media print { @keyframes slide { to {opacity:.4} } }"
  const frames = parseKeyframes(css, { media: (q) => q === "screen" }).get("slide")
  assert.deepEqual(frames, [
    { offset: 0, opacity: "0", left: "0px" },
    { offset: 0.5, opacity: ".25", left: "0px", easing: "ease-in" },
    { offset: 1, opacity: "1", left: "100px" },
  ])
  assert.deepEqual(parseKeyframes(css, { media: () => true }).get("slide"), [{ offset: 1, opacity: ".4" }])
  const [spec] = parseAnimations("slide 1s linear both")
  const t = new Timeline(),
    a = t.animate("x", frames, spec)
  t.seek(750)
  assert.equal(a.animationName, "slide")
  assert.ok(parseFloat(a.sample().left) < 32)
  assert.ok(parseFloat(a.sample().left) > 31)
})
test("CSS shorthand, repeated longhands, quoted names and keyframe-local easing", () => {
  const specs = parseAnimations(
    '1s ease-in 250ms 2 alternate both paused rise, 400ms steps(4, start) -100ms infinite "long name"',
  )
  assert.deepEqual(specs[0], {
    animationName: "rise",
    duration: 1000,
    delay: 250,
    iterations: 2,
    direction: "alternate",
    fill: "both",
    playState: "paused",
    keyframeEasing: "ease-in",
  })
  assert.equal(specs[1].animationName, "long name")
  assert.equal(specs[1].delay, -100)
  assert.equal(specs[1].iterations, Infinity)
  assert.deepEqual(
    parseAnimations({
      "animation-name": "a,b,c",
      "animation-duration": "1s,2s",
      "animation-delay-start": "-.25s",
    }).map((s) => [s.duration, s.delay]),
    [
      [1000, -250],
      [2000, -250],
      [1000, -250],
    ],
  )
  assert.deepEqual(parseAnimations("none"), [])
  assert.throws(() => parseAnimations("rise -1s"), TypeError)
  const t = new Timeline()
  const a = t.animate("x", [{ opacity: 0 }, { offset: 0.5, opacity: 0.5 }, { opacity: 1 }], specs[0])
  t.seek(500)
  assert.ok(Number(a.sample().opacity) < 0.16)
})
