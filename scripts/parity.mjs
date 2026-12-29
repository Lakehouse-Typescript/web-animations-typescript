import assert from "node:assert/strict"
import { chromium } from "playwright"
import { Timeline, parseAnimations, parseKeyframes } from "web-animations-typescript"

// Freeze a native effect, then set its local time explicitly. No frame sleeps
// or wall-clock offsets are involved in either side of the comparison.
// Compare either side of discontinuities that cannot be represented exactly in native seconds.
const times = [
  -50, 0, 25, 50, 74.99, 75.01, 125, 156.25, 187.5, 218.75, 250, 375, 19.99, 20.01, 39.99, 40, 40.01, 59.99,
  60.01, 100, 119.99, 120.01, 140, 200, 220, 239.99, 240.01, 290, 300, 340, 440, 500,
].sort((a, b) => a - b)
const samples = []
const frames = [
  { opacity: 0, width: "10px", backgroundColor: "#003366", transform: "translateX(0px) rotate(0deg)" },
  { opacity: 1, width: "90px", backgroundColor: "#ffcc99", transform: "translateX(80px) rotate(90deg)" },
]
for (const direction of ["normal", "alternate", "reverse", "alternate-reverse"])
  for (const fill of ["none", "backwards", "forwards", "both"]) {
    samples.push({
      frames,
      options: { duration: 100, delay: 40, endDelay: 20, iterations: 2.5, direction, fill },
    })
  }
for (const extra of [
  { duration: 125, delay: 125, iterations: 3, easing: "steps(4, end)" },
  { duration: 0, delay: 40 },
  { iterations: 0, delay: 40 },
  { iterationStart: 0.5, iterations: 1.5 },
  { delay: -80, iterations: 2, endDelay: -30 },
  { delay: -170 },
  { delay: 40, endDelay: -50 },
  { easing: "ease-in-out" },
  { easing: "cubic-bezier(.7, .2, .25, .95)" },
  { easing: "linear(0, .8 50%, 1)" },
  { easing: "linear(0% 25% 0, 75% 100% 1)" },
  { easing: "linear(0, 50% .2, 50% .8, 1)", iterationStart: 0.5, delay: 40 },
  { easing: "steps(4, jump-none)" },
  { easing: "steps(5, jump-both)" },
  { easing: "steps(5, start)", delay: 40 },
  { direction: "reverse", easing: "step-start", delay: 40 },
  { direction: "alternate", iterations: 3, easing: "steps(4, end)" },
])
  samples.push({ frames, options: { duration: 100, fill: "both", ...extra } })
samples.push({
  frames: [
    { opacity: 0, width: "0px", easing: "ease-in" },
    { opacity: 0.7, offset: 0.4, easing: "steps(3)" },
    { opacity: 1, width: "80px" },
  ],
  options: { duration: 100, fill: "both" },
})
const css =
  "@keyframes slide {from {opacity:0; width:10px} 50% {opacity: .7; animation-timing-function: ease-out} to {opacity:1; width:90px}}"
const shorthand = "100ms ease-in 40ms 2 alternate both paused slide"
const browser = await chromium.launch()
let checked = 0
let failed = 0
function compare(property, value, expected, tolerance, which) {
  checked++
  if (
    value === expected ||
    (typeof value === "number" && typeof expected === "number" && Math.abs(value - expected) <= tolerance)
  )
    return
  if (failed++ < 10) console.error(which, property, { value, expected })
}
try {
  const page = await browser.newPage()
  const native = await page.evaluate(
    ({ samples, times, css, shorthand }) => {
      const target = document.createElement("div")
      target.style.cssText = "opacity: .4; width:30px"
      document.body.append(target)
      const read = (a) => {
        a.pause()
        const rows = times.map((t) => {
          a.currentTime = t
          const { progress, currentIteration, activeDuration, endTime } = a.effect.getComputedTiming()
          const s = getComputedStyle(target)
          const matrix = new DOMMatrix(s.transform === "none" ? undefined : s.transform)
          const color = s.backgroundColor.match(/\d+/g).slice(0, 3).map(Number)
          return {
            progress,
            currentIteration,
            activeDuration,
            endTime,
            opacity: +s.opacity,
            width: parseFloat(s.width),
            x: matrix.e,
            angle: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
            color,
          }
        })
        a.cancel()
        return rows
      }
      const rows = samples.map(({ frames, options }) => read(target.animate(frames, options)))
      const sheet = document.createElement("style")
      sheet.textContent = css
      document.head.append(sheet)
      target.style.animation = shorthand
      rows.push(read(target.getAnimations()[0]))
      return rows
    },
    { samples, times, css, shorthand },
  )
  const [options] = parseAnimations(shorthand)
  samples.push({ frames: parseKeyframes(css).get(options.animationName), options })
  for (const [i, sample] of samples.entries()) {
    const t = new Timeline()
    const a = t.animate("box", sample.frames, sample.options)
    a.pause()
    for (const [j, time] of times.entries()) {
      a.currentTime = time
      const expected = native[i][j],
        computed = a.effect.getComputedTiming()
      const actual = a.sample({ opacity: ".4", width: "30px" })
      const which = "scenario " + i + " at " + time + "ms"
      for (const property of ["progress", "currentIteration", "activeDuration", "endTime"])
        compare(property, computed[property], expected[property], 1e-5, which)
      compare("opacity", Number(actual.opacity ?? 0.4), expected.opacity, 1e-5, which)
      compare("width", parseFloat(actual.width ?? 30), expected.width, 0.02, which)
      if (actual.transform) {
        const numbers = actual.transform.match(/[-+]?\d*\.?\d+/g).map(Number)
        compare("x", numbers[0], expected.x, 0.001, which)
        compare("angle", numbers[1], expected.angle, 0.001, which)
      }
      if (actual["background-color"]) {
        const rgb = actual["background-color"].match(/\d+/g).map(Number)
        for (let c = 0; c < 3; c++) compare("rgb"[c], rgb[c], expected.color[c], 1, which)
      }
    }
  }
} finally {
  await browser.close()
}
assert.equal(failed, 0, failed + " of " + checked + " native comparisons failed")
console.log(checked + " Chromium value comparisons passed across " + samples.length + " scenarios")
