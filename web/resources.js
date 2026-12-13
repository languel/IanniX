// Score resources from NxDocument::restoreDefaults and UiRender's video input.
export const defaultColors = new Map([
  ['gui_accent', [85, 138, 169, 204]],
  ['background_texture_tint', [255, 255, 255, 255]],
])
for (const dark of [true, false]) {
  const prefix = dark ? 'darktheme_' : 'lighttheme_'
  const ink = dark ? 255 : 0
  const gray = (alpha) => [ink, ink, ink, alpha]
  const snap = dark ? [90, 25, 15, 255] : [255, 190, 190, 255]
  for (const [key, value] of Object.entries({
    axis: gray(dark ? 25 : 10),
    background: dark ? [0, 0, 0, 255] : [242, 241, 237, 255],
    cursor_active: [255, 80, 30, 255],
    cursor_inactive: gray(92),
    curve_active: gray(175),
    curve_inactive: gray(92),
    grid: gray(dark ? 35 : 15),
    gui_axisSnap: snap,
    gui_gridSnap: snap,
    gui_object_hover: dark ? [35, 255, 165, 255] : [220, 0, 90, 255],
    gui_object_selection: dark ? [255, 240, 35, 255] : [0, 15, 220, 255],
    gui_selection: gray(40),
    simple_curve_active: [115, 159, 89, 255],
    simple_curve_inactive: [115, 159, 89, 255],
    trigger_active: [0, 185, 255, 255],
    trigger_inactive: gray(92),
  }))
    defaultColors.set(prefix + key, value)
}

export const defaultTextures = new Map(
  ['background', 'cursor_active', 'cursor_inactive', 'syphon', 'trigger_active', 'trigger_inactive'].map(
    (name) => {
      const r = name === 'background' || name === 'syphon' ? 4 : 1
      return [name, { file: '', box: [-r, r, r, -r] }]
    },
  ),
)

export function textureRect([left, top, right, bottom]) {
  return [(left + right) / 2, (top + bottom) / 2, right - left, top - bottom]
}
export function textureBox([x, y, width, height]) {
  return [x - width / 2, y + height / 2, x + width / 2, y - height / 2]
}
