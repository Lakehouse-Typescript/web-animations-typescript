import {
  Timeline,
  parseAnimations,
  parseKeyframes,
  interpolate,
  timingAt,
  type Animation,
  type Keyframes,
  type ComputedTiming,
  type Style,
} from "web-animations-typescript"

const t = new Timeline<string>()
const input: Keyframes = [
  { opacity: 0, transform: "translateX(0px)" },
  { opacity: 1, transform: "translateX(20px)" },
]
const animation: Animation<string> = t.animate("badge", input, { duration: 500, fill: "both" })
t.advance(250)
animation.pause()
animation.seek(300)
animation.play()
animation.effect.setKeyframes({ opacity: [0, 1], offset: [0, 1] })
animation.effect.updateTiming({ duration: 1000 })
const timing: ComputedTiming = animation.effect.getComputedTiming()
const style: Style = t.sample("badge", { color: "black" })
interpolate("width", "1px", "2px", timing.progress ?? 0)
timingAt(10, 100)
const [options] = parseAnimations("1s slide")
const frames = parseKeyframes("@keyframes slide { to {opacity:1} }").get(options.animationName)
if (frames) t.animate("badge", frames, options).sample(style)
