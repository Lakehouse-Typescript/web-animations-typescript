import { list } from "postcss"
import { clamp, color, fmt, mixColor, scalar, type SampleContext, type Style } from "./values.js"
import { transform } from "./transform.js"

export const propertyName = (key: string) =>
  key.startsWith("--") ? key : key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())

const initial: Style = {
  opacity: "1",
  color: "black",
  "background-color": "transparent",
  transform: "none",
  translate: "none",
  rotate: "none",
  scale: "none",
  "font-weight": "400",
  "font-size": "16px",
}

export function defaultValue(property: string) {
  if (Object.hasOwn(initial, property)) return initial[property]
  if (property.endsWith("-color")) return "currentcolor"
  return /^(?:width|height|top|left|bottom|right)$/.test(property) ? "auto" : "0px"
}

function numericList(a: string, b: string, t: number, context: SampleContext) {
  const x = list.space(a),
    y = list.space(b)
  if (x.length !== y.length || x.length < 2) return undefined
  const values = x.map((s, i) => scalar(s, y[i], t, context))
  return values.every((v) => v !== undefined) ? values.join(" ") : undefined
}

export function interpolate(
  property: string,
  from: string | number,
  to: string | number,
  t: number,
  context: SampleContext = {},
): string {
  const name = propertyName(property)
  let a = String(from).trim(),
    b = String(to).trim()
  if (name.startsWith("--")) return t < 0.5 ? a : b
  if (name === "transform") return transform(a, b, t, context) ?? (t < 0.5 ? a : b)
  if (name === "visibility" && [a, b].includes("visible")) return t <= 0 ? a : t >= 1 ? b : "visible"
  if (
    name === "color" ||
    name.endsWith("-color") ||
    name === "fill" ||
    name === "stroke" ||
    name === "background"
  ) {
    const x = color(a),
      y = color(b)
    if (x && y) return mixColor(x, y, t)
  }
  if (name === "scale" || name === "translate" || name === "rotate") {
    const identity = name === "scale" ? "1" : name === "rotate" ? "0deg" : "0px"
    const length = Math.max(list.space(a).length, list.space(b).length)
    const expand = (v: string) =>
      v === "none"
        ? Array(length).fill(identity).join(" ")
        : length === 2 && list.space(v).length === 1
          ? v + " " + (name === "scale" ? v : identity)
          : v
    a = expand(a)
    b = expand(b)
  }
  if (name === "font-weight") {
    const weight = (v: string) => (v === "normal" ? "400" : v === "bold" ? "700" : v)
    a = weight(a)
    b = weight(b)
  }
  if (name === "opacity" || name.endsWith("-opacity")) {
    const alpha = (v: string) => (v.endsWith("%") ? String(Number(v.slice(0, -1)) / 100) : v)
    a = alpha(a)
    b = alpha(b)
  }
  const value = scalar(a, b, t, context) ?? numericList(a, b, t, context)
  if (value === undefined) return t < 0.5 ? a : b
  if (name === "opacity" || name.endsWith("-opacity")) return fmt(clamp(parseFloat(value)))
  if (/^(?:z-index|order|column-count)$/.test(name)) return String(Math.round(Number(value)))
  return value
}
