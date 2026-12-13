import { Scan } from 'lucide'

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
  curve: [path('M2 15Q5 26 7 13C9 -2 14 1 22 16')],
  cursor: reader('translate(-2 0)'),
}
const curves = {
  Circle: [ring(8.5)],
  'Smooth curve': objects.curve,
  'Straight curve': [path('M2 15L5 21L11 3L22 16')],
  Equation: [path('M2 12C3 -1 6 -1 7.5 12S12 21 13 12S17 6 18 12S21 16 22 12')],
}
const transforms = {
  Circle: 'translate(6 6) rotate(-45) scale(.72) translate(-12 -12)',
  'Smooth curve': 'translate(17 9) rotate(50) scale(.72) translate(-12 -12)',
  'Straight curve': 'translate(16.5 9.5) rotate(50) scale(.72) translate(-12 -12)',
  Equation: 'translate(7.5 12) rotate(83) scale(.66) translate(-12 -12)',
}
export function curveIcon(name, withCursor) {
  return withCursor ? [...curves[name], ...reader(transforms[name])] : curves[name]
}
export const addReader = [...reader('translate(-5 0)'), path('M15 17H23M19 13V21')]
export const timelineIcon = [path('M2 12H22'), ...reader('translate(-4 0)')]
export function filterIcon(type) {
  return [
    ...Scan,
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
export const playSelected = [...Scan, path('M9 6.5L17 12L9 17.5Z', { fill: 'currentColor' })]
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
