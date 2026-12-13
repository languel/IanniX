import jsep from 'jsep'
const math = Object.fromEntries(
  'abs acos acosh asin asinh atan atan2 atanh ceil cos cosh exp floor hypot log log2 log10 max min pow round sign sin sinh sqrt tan tanh trunc'
    .split(' ')
    .map((name) => [name, Math[name]]),
)
math.random = (a = 0, b = 1) => a + Math.random() * (b - a)
const operators = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '%': (a, b) => a % b,
  '**': (a, b) => a ** b,
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
}
function compile(node) {
  switch (node.type) {
    case 'Literal':
      if (typeof node.value === 'number') return () => node.value
      break
    case 'Identifier': {
      const key = node.name
      if (key === 'PI' || key === 'pi') return () => Math.PI
      if (key === 'TWO_PI') return () => 2 * Math.PI
      return (env) => (Object.hasOwn(env, key) ? Number(env[key]) : 0)
    }
    case 'UnaryExpression': {
      const fn = compile(node.argument)
      if (node.operator === '-') return (env) => -fn(env)
      if (node.operator === '+') return fn
      break
    }
    case 'BinaryExpression': {
      const fn = operators[node.operator]
      if (!fn) break
      const a = compile(node.left),
        b = compile(node.right)
      return (env) => fn(a(env), b(env))
    }
    case 'CallExpression': {
      const name = node.callee.name
      if (!Object.hasOwn(math, name)) break
      const fn = math[name],
        args = node.arguments.map(compile)
      if (args.length === 1) return (env) => fn(args[0](env))
      return (env) => fn(...args.map((arg) => arg(env)))
    }
  }
  throw Error('Unsupported expression: ' + node.type)
}
export function expression(source) {
  const tree = jsep(source.replaceAll('^', '**'))
  if (tree.type === 'Compound') return tree.body.map(compile)
  return [compile(tree)]
}
export function sampleCurve(o) {
  const coordinates = expression(o.equation)
  const n = Math.min(8192, Math.max(2, Math.round(o.samples || 512)))
  const env = { ...o.params }
  o.points = Array.from({ length: n + 1 }, (_, i) => {
    env.t = i / n
    const [x, y = 0, z = 0] = coordinates.map((f) => f(env))
    if (![x, y, z].every(Number.isFinite)) throw Error('Invalid equation on curve ' + o.id)
    return o.polar
      ? [x * Math.sin(y) * Math.cos(z), x * Math.cos(y), x * Math.sin(y) * Math.sin(z)]
      : [x, y, z]
  })
}
