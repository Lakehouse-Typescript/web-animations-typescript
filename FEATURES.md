# Web Animations TypeScript features

[Project overview](README.md) · [Quick start](README.md#quick-start)

[Run the beacon demo](README.md#quick-start) with `npm run demo`. The [timeline example](examples/timeline.mjs) samples nine points in a two-second trip. Compare the positions at 500 ms and 1,500 ms to see the beacon pass the same point in opposite directions.

## Set the timing

- [Read CSS keyframes](README.md#read-css-keyframes) and animation shorthand, or supply keyframe arrays directly. Choose easing for the whole iteration or for an individual segment.
- [Control the timeline](README.md#timeline-and-effects) with `seek` and `advance`. Pause, reverse or resume one animation while the rest of the timeline moves.
- Inspect progress and iteration with `getComputedTiming()`. Update the timing or keyframes while retaining the current animation handle.

## Sample a frame

Read one effect with `animation.sample()` or combine effects for a target with `clock.sample()`. The [style guide](README.md#style-values) describes how to resolve variables, interpolate colors and transforms, and supply dimensions for percentage translations.
