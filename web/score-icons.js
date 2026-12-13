// Lucide-compatible 24-unit outlines. A reader is a bar perpendicular to
// its path, with a small filled triangle pointing along the path.
const path = (d, attrs = {}) => ['path', { d, ...attrs }]
const ring = (r, attrs = {}) => ['circle', { cx: 12, cy: 12, r, ...attrs }]
const reader = (transform = '') => [
  path('M12 4V20', { class: 'reader', transform, 'stroke-width': 2 }),
  path('M12 8L17 12L12 16Z', { class: 'reader', transform, fill: 'currentColor', 'stroke-width': 1 }),
]
export const objects = {
  trigger: [ring(9, { class: 'target' }), ring(3.5, { class: 'target', fill: 'currentColor' })],
  curve: [path('M2 16C6 16 5 4 10 4S14 20 18 20Q21 20 22 10')],
  cursor: reader('translate(-2 0)'),
}
const curves = {
  Circle: [ring(8.5)],
  'Smooth curve': objects.curve,
  'Straight curve': [path('M2 16L8 4L15 20L22 7')],
  Equation: [path('M2 16Q5 -5 10 11T16 12'), path('M15 21C19 22 17 8 21 8H22M16 13H21')],
}
const transforms = {
  Circle: 'translate(6 6) rotate(-45) scale(.72) translate(-12 -12)',
  'Smooth curve': 'translate(13.8 11.5) rotate(70) scale(.72) translate(-12 -12)',
  'Straight curve': 'translate(11.5 12) rotate(66) scale(.72) translate(-12 -12)',
  Equation: 'translate(10 11) rotate(65) scale(.66) translate(-12 -12)',
}
export function curveIcon(name, withCursor) {
  return withCursor ? [...curves[name], ...reader(transforms[name])] : curves[name]
}
export const addReader = [...reader('translate(-5 0)'), path('M15 17H23M19 13V21')]
export const timelineIcon = [path('M2 12H22'), ...reader('translate(-4 0)')]
const bounds = path('M8 2H2V8M16 2H22V8M2 16V22H8M16 22H22V16', { 'stroke-dasharray': '3 3' })
export function filterIcon(type) {
  return [
    bounds,
    ...objects[type].map(([tag, attrs]) => [
      tag,
      {
        ...attrs,
        transform: 'translate(4.8 4.8) scale(.6) ' + (attrs.transform || ''),
        'stroke-width': 2.6,
      },
    ]),
  ]
}
export const playSelected = [bounds, path('M9 6.5L17 12L9 17.5Z', { fill: 'currentColor' })]
export const labelsIcon = [
  path('M1 17L4 7L7 17M2 14H6M10 7V17M10 14C10 9 15 9 15 14S10 18 10 14M23 12C17 7 17 21 23 16', {
    'stroke-width': 2,
  }),
]
export const snapIcon = (axis) => [
  path('M2 15V9A7 7 0 0 1 16 9V15H12V9A3 3 0 0 0 6 9V15ZM2 11H6M12 11H16'),
  path(axis === 'X' ? 'M15 16L21 22M21 16L15 22' : 'M15 16L18 19L21 16M18 19V22', {
    'stroke-width': 2,
    transform: 'translate(1 0)',
  }),
]
