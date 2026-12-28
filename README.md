# web-animations-typescript

Sample Web Animations and CSS keyframes at explicit times. A timeline starts at zero and advances only when you move it. The package runs in Node.js and accepts any target identity, including a string, an object or a DOM element.

## Try it

Use Node.js 20 or newer. From the source checkout, run the following commands.

```sh
npm ci
npm test
npm run demo
```

The [demo](examples/timeline.mjs) prints the color, opacity and position of a beacon moving out and back over two seconds.

```ts
import { Timeline } from "web-animations-typescript"

const clock = new Timeline<string>()
const badge = clock.animate(
  "badge",
  { opacity: [0, 1], transform: ["translateX(0px)", "translateX(160px)"] },
  { duration: 1000, fill: "both" },
)

clock.seek(500)
console.log(badge.sample()) // { opacity: "0.5", transform: "translateX(80px)" }

badge.pause()
clock.advance(300)
console.log(badge.currentTime) // 500
badge.reverse()
clock.advance(100)
console.log(badge.currentTime) // 400
```

## Read CSS keyframes

`parseKeyframes` collects named rules and merges repeated offsets in source order. Pass `media` and `supports` callbacks to select conditional rules for a viewport. `parseAnimations` reads a shorthand string or a record of computed CSS longhands. It returns one options object per named animation, with repeated timing lists resolved.

```js
import { Timeline, parseAnimations, parseKeyframes } from "web-animations-typescript"

const rules = parseKeyframes(`
  @keyframes rise {
    from { top: 80px }
    50%  { top: 20px; animation-timing-function: ease-out }
    to   { top: 0px }
  }
`)
const [options] = parseAnimations("rise 1s linear 2 alternate both")
const clock = new Timeline()
const animation = clock.animate("marker", rules.get(options.animationName), options)
clock.seek(500)
console.log(animation.sample().top) // 20px
```

CSS timing functions apply between keyframes. An imperative `easing` option applies to the whole iteration. Set `easing` on an individual keyframe to control the segment that starts there.

## Timeline and effects

All durations and times are in milliseconds. The optional callback passed to `new Timeline(onChange)` runs synchronously when the clock, playback state or an effect changes.

| Operation                                                        | Result                                                                                                                       |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `clock.seek(ms)`, `clock.advance(delta)`                         | Set the absolute document time or move it by a signed interval. Seeking backward can revisit a completed animation.          |
| `clock.animate(target, frames, options)`                         | Create a running animation with an array of keyframes or property-indexed arrays. A number sets the duration.                |
| `animation.play()`, `pause()`, `seek(ms)`, `reverse()`           | Control one animation's local clock. A paused animation holds its time as the timeline moves.                                |
| `animation.finish()`, `cancel()`                                 | Move to the playback endpoint or remove the effect. A saved handle can play again.                                           |
| `animation.effect.getComputedTiming()`                           | Read progress, iteration, active duration, end time and local time. Progress is `null` outside the configured fill interval. |
| `animation.effect.updateTiming(options)`, `setKeyframes(frames)` | Replace timing fields or the keyframe sequence while retaining the handle and clock.                                         |
| `clock.getAnimations(target?)`                                   | Read current effects and finished effects with fill, optionally filtered by target.                                          |
| `clock.sample(target, base, context)`                            | Return a fresh style with replacement effects applied in creation order.                                                     |
| `animation.sample(base, context)`                                | Read only the animated properties of one effect.                                                                             |

Timing options include `delay`, `endDelay`, `duration`, `iterations` (including fractions and `Infinity`), `iterationStart`, `direction`, `fill`, `easing` and `playbackRate`. The standalone `timingAt`, `easing`, `normalizeKeyframes` and `interpolate` functions work independently of a timeline.

## Style values

Samples use kebab-case property names and CSS strings. Supply a base style for missing endpoints. A sample context can resolve variables with `resolve(value, property)`, convert relative dimensions with `pixels(value, basis)`, and supply `width` and `height` for percentage translations.

The interpolator handles numbers, absolute lengths, percentages, angles, premultiplied sRGB colors and compatible lists of transform functions. It preserves mixed percentage and pixel lengths as CSS calculations. Mismatched 2D transforms use matrix decomposition. Other values switch discretely at the midpoint. The embedding renderer owns layout, painting and event delivery.

## Verification

- `npm test` checks exact millisecond boundaries, playback controls, interpolation, CSS parsing and timing.
- `npm run test:package` installs the packed module in a temporary project, compiles a strict TypeScript consumer and runs the packaged example.
- `npx playwright install chromium` followed by `npm run test:parity` compares controlled effects with native Chromium. The script samples both sides of discontinuities that fall between exactly representable values in the browser's clock.

The timing and interpolation reference points are [Web Animations](https://www.w3.org/TR/web-animations-1/), [CSS Animations](https://www.w3.org/TR/css-animations-1/), [CSS Easing](https://www.w3.org/TR/css-easing-2/) and [CSS Transforms](https://www.w3.org/TR/css-transforms-1/).

## License

[Apache 2.0](LICENSE)
