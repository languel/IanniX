export function hsv([h, s, v, a = 255]) {
  const channel = (n) => {
    const k = (n + (((h % 360) + 360) % 360) / 60) % 6
    return Math.round(v * (1 - (s / 255) * Math.max(0, Math.min(k, 4 - k, 1))))
  }
  return [channel(5), channel(3), channel(1), a]
}
export function rgba(o, colors, dark, selected = false) {
  const theme = dark ? 'darktheme' : 'lighttheme'
  function resolve(value) {
    if (Array.isArray(value)) return value
    return (value?.startsWith('_') && colors.get(theme + value)) || colors.get(value)
  }
  const key = (o.simple ? '_simple_' : '_') + o.type + (o.active ? '_active' : '_inactive')
  const ink = dark ? 255 : 0
  const fallback = !o.active
    ? [ink, ink, ink, 45]
    : o.type === 'cursor'
      ? [255, 80, 30, 255]
      : o.type === 'trigger'
        ? [0, 185, 255, 255]
        : o.simple
          ? [115, 159, 89, 255]
          : [ink, ink, ink, 255]
  const base = resolve(o.active ? o.color : o.inactive) ?? resolve(key) ?? fallback
  const multiplier = resolve(o.multiply)
  const result = [0, 1, 2, 3].map((i) =>
    Math.max(0, Math.min(255, ((base[i] ?? 255) * (multiplier?.[i] ?? 255)) / 255)),
  )
  return selected && result[3]
    ? (resolve('_gui_object_selection') ?? (dark ? [255, 181, 132, 255] : [173, 75, 20, 255]))
    : result
}
export function hex(color) {
  return (
    '#' +
    color
      .slice(0, 3)
      .map((v) => Math.round(v).toString(16).padStart(2, '0'))
      .join('')
  )
}
export function rgb(value) {
  return value
    .slice(1)
    .match(/../g)
    .map((v) => parseInt(v, 16))
}
