# Web Animations TypeScript - Inspect CSS keyframes at any point in time

Set the clock to any point in a CSS animation and read the style at that instant. Use a string, a plain object or a DOM element as the target. The timeline runs in Node.js.

Node.js 20+ · [Quick start](#quick-start) · [Install from source](#install-from-source) · [Check the direction of travel](#check-the-direction-of-travel) · [Features](https://github.com/Lakehouse-Typescript/web-animations-typescript/blob/main/FEATURES.md) · [Ecosystem](https://github.com/Lakehouse-Typescript/lakehouse-ecosystem-docs) · [Apache 2.0](LICENSE)

<a id="try-it"></a>

## Quick start

Run the [beacon animation](examples/timeline.mjs) from the repository root.

```sh
npm ci
npm test
npm run demo
```

The demo samples the beacon every 250 ms. Compare 500 ms with 1,500 ms. Both rows show `translateX(80px)`, once on the way out and once on the way back.

## Control the clock

Pause the badge halfway through its animation. Advancing the clock by 300 ms leaves the badge at 500 ms. Reverse playback and advance another 100 ms to bring it back to 400 ms.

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

Read a CSS rule with `parseKeyframes` and its animation shorthand with `parseAnimations`. At 500 ms, the marker reaches the middle keyframe at `20px`.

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

- `parseKeyframes` collects named rules and merges repeated offsets in source order. Pass `media` and `supports` callbacks to select conditional rules for a viewport.
- `parseAnimations` accepts a shorthand string or computed CSS longhands. It resolves repeated timing lists and returns one options object per named animation.

CSS timing functions apply between keyframes. In the TypeScript API, set `easing` on the animation for a whole iteration or on a keyframe for just the segment that follows it.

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

Samples use kebab-case property names and CSS strings. Supply a base style to fill in keyframe endpoints. A sample context can resolve variables with `resolve(value, property)`, convert relative dimensions with `pixels(value, basis)`, and supply `width` and `height` for percentage translations.

The interpolator handles numbers, absolute lengths, percentages, angles, premultiplied sRGB colors and compatible lists of transform functions. It preserves mixed percentage and pixel lengths as CSS calculations. For 2D transforms with different function lists, the interpolator uses matrix decomposition. Other values switch discretely at the midpoint. The embedding renderer owns layout, painting and event delivery.

## Check the direction of travel

Sample the beacon just before and after `500 ms`, then repeat around `1,500 ms`. The center positions match, but the neighboring samples move in opposite directions. [Compositor](https://github.com/Lakehouse-Typescript/compositor-typescript) shows how to keep selection aligned with a transformed layer.

## Install from source

Run these commands from the repository root to test the package in a temporary project. The final command prints `Timeline`, confirming that the installed package exports it.

```sh
npm install
app=$(mktemp -d)
npm pack --silent --pack-destination "$app"
npm --prefix "$app" install "$app"/*.tgz
(cd "$app" && node --input-type=module -e "import { Timeline } from 'web-animations-typescript'; console.log(Timeline.name)")
```

## Verification

- `npm test` checks exact millisecond boundaries, playback controls, interpolation, CSS parsing and timing.
- `npm run test:package` installs the packed module in a temporary project, compiles a strict TypeScript consumer and runs the packaged example.
- `npx playwright install chromium` followed by `npm run test:parity` compares controlled effects with native Chromium. The script samples both sides of discontinuities that fall between exactly representable values in the browser's clock.

The timing and interpolation reference points are [Web Animations](https://www.w3.org/TR/web-animations-1/), [CSS Animations](https://www.w3.org/TR/css-animations-1/), [CSS Easing](https://www.w3.org/TR/css-easing-2/) and [CSS Transforms](https://www.w3.org/TR/css-transforms-1/).

## License

[Apache 2.0](LICENSE)
