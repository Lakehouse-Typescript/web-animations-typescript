// Run `npm run demo` from the repository root.

import { Timeline, parseAnimations, parseKeyframes } from "web-animations-typescript"

const css =
  "@keyframes beacon { from { opacity: .25; transform: translateX(0px); background-color: #12475a } to { opacity: 1; transform: translateX(160px); background-color: #00a389 } }"
const [options] = parseAnimations("beacon 1s ease-in-out 2 alternate both")
const frames = parseKeyframes(css).get(options.animationName)
const clock = new Timeline()
const beacon = clock.animate("beacon", frames, options)
const rows = []
for (const ms of [0, 250, 500, 750, 1000, 1250, 1500, 1750, 2000]) {
  clock.seek(ms)
  rows.push({ ms, ...beacon.sample() })
}
console.table(rows)
