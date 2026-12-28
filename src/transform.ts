import { list } from "postcss"
import { degrees, fmt, mix, pixelValue, scalar, type SampleContext } from "./values.js"

type Op = { name: string; args: string[] }
type Matrix = [number, number, number, number, number, number]
const identity: Matrix = [1, 0, 0, 1, 0, 0]
const factor = (s: string) => (s.endsWith("%") ? parseFloat(s) / 100 : Number(s))
function operations(input: string): Op[] | undefined {
  if (input === "none") return []
  const parts: Op[] = []
  const head = /\s*([a-zA-Z0-9]+)\(/y
  while (head.lastIndex < input.length) {
    const m = head.exec(input)
    if (!m) return
    const start = head.lastIndex
    let i = start,
      depth = 1
    while (depth && i < input.length) {
      const ch = input[i++]
      if (ch === "(") depth++
      if (ch === ")") depth--
    }
    if (depth) return
    const source = input.slice(start, i - 1).trim()
    const args = source.includes(",") ? list.comma(source) : list.space(source)
    parts.push({ name: m[1], args })
    head.lastIndex = i
  }
  return parts
}
function primitive(op: Op): Op {
  const name = op.name.toLowerCase()
  const [x, y] = op.args
  if (name === "translatex") return { name: "translate", args: [x, "0px"] }
  if (name === "translatey") return { name: "translate", args: ["0px", x] }
  if (name === "translate") return { name, args: [x, y ?? "0px"] }
  if (name === "scalex") return { name: "scale", args: [x, "1"] }
  if (name === "scaley") return { name: "scale", args: ["1", x] }
  if (name === "scale") return { name, args: [x, y ?? x] }
  if (name === "rotatez") return { name: "rotate", args: [x] }
  if (name === "skew") return { name, args: [x, y ?? "0deg"] }
  return { name, args: op.args }
}
function unit(op: Op): Op {
  const name = op.name.toLowerCase()
  const args =
    name === "matrix" ? identity.map(String) : op.args.map(() => (name.startsWith("scale") ? "1" : "0"))
  return { name: op.name, args }
}
function product([a, b, c, d, e, f]: Matrix, [x, y, z, w, u, v]: Matrix): Matrix {
  return [a * x + c * y, b * x + d * y, a * z + c * w, b * z + d * w, a * u + c * v + e, b * u + d * v + f]
}
function matrix(ops: Op[], ctx: SampleContext) {
  let m = identity
  for (const op of ops) {
    const { name, args } = primitive(op)
    const [x, y] = args
    const radians = (arg: string) => (degrees(arg) * Math.PI) / 180
    let n: Matrix
    switch (name) {
      case "matrix":
        if (args.length !== 6) return
        n = args.map(Number) as Matrix
        break
      case "translate":
        n = [1, 0, 0, 1, pixelValue(x, ctx, ctx.width ?? NaN), pixelValue(y, ctx, ctx.height ?? NaN)]
        break
      case "scale":
        n = [factor(x), 0, 0, factor(y), 0, 0]
        break
      case "rotate": {
        const a = radians(x),
          co = Math.cos(a),
          si = Math.sin(a)
        n = [co, si, -si, co, 0, 0]
        break
      }
      case "skewx":
      case "skewy":
      case "skew":
        n = [
          1,
          name === "skewx" ? 0 : Math.tan(radians(name === "skewy" ? x : y)),
          name === "skewy" ? 0 : Math.tan(radians(x)),
          1,
          0,
          0,
        ]
        break
      default:
        return
    }
    if (!n.every(Number.isFinite)) return
    m = product(m, n)
  }
  return m
}
function decompose([a, b, c, d, e, f]: Matrix) {
  const determinant = a * d - b * c
  if (!determinant) return
  const sx = Math.hypot(a, b) * (determinant < 0 && a < d ? -1 : 1),
    sy = determinant / sx
  return { sx, sy, angle: Math.atan2(b / sx, a / sx), shear: (a * c + b * d) / determinant, e, f }
}
function matrixMix(a: Op[], b: Op[], t: number, ctx: SampleContext) {
  const ma = matrix(a, ctx),
    mb = matrix(b, ctx)
  const x = ma && decompose(ma),
    y = mb && decompose(mb)
  if (!x || !y) return
  if ((x.sx < 0 && y.sy < 0) || (x.sy < 0 && y.sx < 0)) {
    x.sx *= -1
    x.sy *= -1
    x.angle += Math.PI
  }
  let delta = y.angle - x.angle
  if (delta > Math.PI) delta -= 2 * Math.PI
  if (delta < -Math.PI) delta += 2 * Math.PI
  const angle = x.angle + delta * t,
    co = Math.cos(angle),
    si = Math.sin(angle)
  const sx = mix(x.sx, y.sx, t),
    sy = mix(x.sy, y.sy, t),
    shear = mix(x.shear, y.shear, t)
  const values = [
    sx * co,
    sx * si,
    sy * (co * shear - si),
    sy * (si * shear + co),
    mix(x.e, y.e, t),
    mix(x.f, y.f, t),
  ]
  return "matrix(" + values.map(fmt).join(", ") + ")"
}
export function transform(a: string, b: string, t: number, ctx: SampleContext) {
  const left = operations(a),
    right = operations(b)
  if (!left || !right) return
  const result: string[] = []
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    let x = left[i] ?? unit(right[i]),
      y = right[i] ?? unit(left[i])
    if (x.name !== y.name || x.args.length !== y.args.length) {
      x = primitive(x)
      y = primitive(y)
    }
    if (x.name !== y.name || x.name.toLowerCase() === "matrix" || x.args.length !== y.args.length) {
      const m = matrixMix(left.slice(i), right.slice(i), t, ctx)
      if (!m) return
      result.push(m)
      break
    }
    const args: string[] = []
    for (const [index, s] of x.args.entries()) {
      const dest = y.args[index]
      const v = /^scale/i.test(x.name) ? fmt(mix(factor(s), factor(dest), t)) : scalar(s, dest, t, ctx)
      if (v === undefined || v === "NaN") return
      args.push(v)
    }
    result.push(x.name + "(" + args.join(", ") + ")")
  }
  return result.join(" ") || "none"
}
