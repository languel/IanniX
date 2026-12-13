export const commands = {
  add: 'curve | cursor | trigger · id',
  remove: 'id',
  clear: '',
  setGroup: 'id group',
  setLabel: 'id text',
  setPos: 'id x y z',
  setSize: 'id size',
  setCurve: 'id curve',
  setPointAt: 'id index x y z',
  setSmoothPointAt: 'id index x y z',
  setPointsEllipse: 'id rx ry',
  setPointsTxt: 'id scale font text',
  setEquation: 'id cartesian | polar x, y, z',
  setEquationParam: 'id name value',
  setEquationNbPoints: 'id count',
  setSpeed: 'id [auto] value',
  setPattern: 'id easing 0 1 -1',
  setWidth: 'id width',
  setDepth: 'id depth',
  setOffset: 'id initial start end',
  setMessage: 'id interval, url arguments',
  setMessageInterval: 'id milliseconds',
  setElasticity: 'id factor',
  registerColor: 'name r g b a',
  registerTexture: 'name left top right bottom filename',
  setTriggerOff: 'id duration',
  setBoundsSource: 'id xmin xmax ymin ymax',
  setBoundsTarget: 'id xmin xmax ymin ymax',
  setColor: 'id r g b a',
  setColorHue: 'id h s v a',
  setTexture: 'id texture',
  setActive: 'id 0 | 1',
  setMute: 'id 0 | 1',
  setSolo: 'id 0 | 1',
  center: 'x y z',
  rotate: 'yaw pitch roll',
  zoom: 'percent',
  speed: 'rate',
  play: '1 | 0',
  goto: 'seconds',
  fastrewind: '',
  removePointAt: 'id index',
  setId: 'id newId',
  setBoundsSourceMode: 'id mode',
  setFire: 'id mode',
  trig: 'id',
  setSpeedF: 'id multiplier',
  setTextureActive: 'id texture',
  setTextureInactive: 'id texture',
  setColorActive: 'id r g b a',
  setColorInactive: 'id r g b a',
  setColorMultiply: 'id r g b a',
}

export const descriptions = {
  add: 'Create an object with a numeric ID or use auto for the next free ID.',
  remove: 'Delete the target object.',
  clear: 'Remove all objects from the score.',
  setGroup: 'Assign the object to a named group.',
  setLabel: 'Change the text shown beside the object.',
  setPos: 'Move the object to absolute score coordinates.',
  setSize: 'Scale the object marker.',
  setCurve: 'Attach a cursor to a curve by ID.',
  setPointAt: 'Set a point relative to the curve origin. Indices start at zero.',
  setSmoothPointAt: 'Place a point and smooth the path through its neighbors.',
  setPointsEllipse: 'Draw an ellipse using horizontal and vertical radii.',
  setPointsTxt: 'Trace a text outline as a curve.',
  setEquation: 'Define a parametric curve with three expressions in t.',
  setEquationParam: 'Change a named parameter in the curve equation.',
  setEquationNbPoints: 'Set the number of samples along the equation.',
  setSpeed: 'Set cursor speed or use auto for a traversal duration.',
  setPattern: 'Set cursor easing and the sequence of travel directions.',
  setWidth: 'Change the width of the cursor’s collision plane.',
  setDepth: 'Change the depth of the cursor’s collision plane.',
  setOffset: 'Set the initial offset and trim the start and end of travel.',
  setMessageInterval: 'Change the minimum time between outgoing messages.',
  setElasticity: 'Adjust how closely a curve point follows the pointer while dragging.',
  registerColor: 'Add or replace a named score color.',
  registerTexture: 'Place an image using score coordinates for its edges.',
  setMessage: 'Set the minimum interval in milliseconds and the output message.',
  setTriggerOff: 'Set how long the trigger stays active in seconds.',
  setBoundsSource: 'Set the input coordinate range for cursor mapping.',
  setBoundsTarget: 'Set the output range for mapped cursor values.',
  setColor: 'Set red, green, blue and alpha channels from 0 to 255.',
  setColorHue: 'Set hue, saturation, value and alpha.',
  setTexture: 'Assign a registered texture.',
  setActive: 'Activate or deactivate the object.',
  setMute: 'Mute or unmute the object.',
  setSolo: 'Enable or disable solo playback.',
  center: 'Set the center of the score view.',
  rotate: 'Rotate the view in degrees.',
  zoom: 'Set view scale. Larger values show more of the score.',
  speed: 'Set the playback rate. Use 1 for normal speed.',
  play: 'Start playback with 1 or pause with 0.',
  goto: 'Seek to a time in seconds.',
  fastrewind: 'Return to the beginning of the score.',
  removePointAt: 'Remove a curve point by its zero-based index.',
  setId: 'Assign a new object ID.',
  setBoundsSourceMode: 'Choose the source of cursor mapping bounds.',
  trig: 'Fire a trigger immediately.',
  setSpeedF: 'Multiply the cursor speed.',
  setTextureActive: 'Set the texture shown when the trigger fires.',
  setTextureInactive: 'Set the texture shown when the trigger is idle.',
  setColorActive: 'Set the color of an active object.',
  setColorInactive: 'Set the color of an inactive object.',
  setColorMultiply: 'Tint the object by multiplying its color channels.',
  setFire: 'Set which triggers a cursor can activate.',
}

export function historyFor(previous, lines) {
  const result = previous.slice()
  for (const line of lines) {
    const [name, id, index] = line.trim().split(/\s+/)
    const key = name.toLowerCase()
    const target = key.startsWith('set')
      ? [key, id, /pointat$|equationparam$/.test(key) ? index : ''].join(' ')
      : ['goto', 'speed', 'rotate', 'center', 'zoom'].includes(key)
        ? key
        : null
    if (target && result.at(-1)?.target === target) result.pop()
    result.push({ line, target })
    if (result.length > 10) result.shift()
  }
  return result
}

export function snippet(line, format, port) {
  const [name, ...args] = line.trim().split(/\s+/)
  if (format === 'JavaScript') return 'run(' + JSON.stringify(line) + ');'
  if (format === 'Processing') {
    const values = args.map((v) => (Number.isFinite(Number(v)) ? Number(v) + 'f' : JSON.stringify(v)))
    if (args.every((v) => Number.isFinite(Number(v))))
      return 'iannix.send(' + [JSON.stringify(name), ...values].join(', ') + ');'
    return [
      '{',
      '  OscMessage msg = new OscMessage(' + JSON.stringify('/iannix/' + name) + ');',
      ...values.map((v) => '  msg.add(' + v + ');'),
      '  iannix.oscManager.send(msg, iannix.iannixLocation);',
      '}',
    ].join('\n')
  }
  if (format === 'Max') {
    const parts = [...args]
    const numeric = parts.findIndex(
      (v, i) =>
        i >= (/pointat$/i.test(name) ? 2 : /^set/i.test(name) ? 1 : 0) && Number.isFinite(Number(v)),
    )
    if (numeric >= 0) parts[numeric] = '$1'
    const boxes = [],
      lines = []
    function add(maxclass, text, inputs, outputs) {
      const id = 'obj-' + boxes.length
      if (boxes.length)
        lines.push({ patchline: { source: [boxes.at(-1).box.id, 0], destination: [id, 0] } })
      boxes.push({
        box: {
          id,
          maxclass,
          text,
          numinlets: inputs,
          numoutlets: outputs,
          patching_rect: [20, 20 + boxes.length * 36, text ? 260 : 60, 22],
        },
      })
    }
    if (numeric >= 0) add('flonum', undefined, 1, 2)
    add('message', ['/iannix/' + name, ...parts].join(' '), 2, 1)
    add('newobj', 'udpsend 127.0.0.1 ' + port, 1, 0)
    return JSON.stringify({ boxes, lines })
  }
  return line
}

// Concrete arguments for the reference, independent of the user's current score.
const exampleArgs = {
  add: 'curve 1',
  remove: '1',
  clear: '',
  setGroup: '1 strings',
  setLabel: '1 Voice',
  setPos: '1 2 3 0',
  setSize: '1 1.5',
  setCurve: '2 1',
  setPointAt: '1 0 2 3 0',
  setSmoothPointAt: '1 1 3 2 0',
  setPointsEllipse: '1 3 2',
  setPointsTxt: '1 0.1 Arial Hello',
  setEquation: '1 cartesian 5*t, sin(2*PI*t), 0',
  setEquationParam: '1 param1 0.5',
  setEquationNbPoints: '1 256',
  setSpeed: '2 auto 4',
  setPattern: '2 0 0 1 -1',
  setWidth: '2 1',
  setDepth: '2 1',
  setOffset: '2 0 0 0',
  setMessageInterval: '2 20',
  setElasticity: '1 5',
  registerColor: 'sky 120 180 240 255',
  registerTexture: 'background -4 4 4 -4 logo.png',
  setMessage: '2 20, osc://ip_out:port_out/cursor cursor_xPos cursor_yPos',
  setTriggerOff: '3 0.5',
  setBoundsSource: '2 -5 5 -5 5',
  setBoundsTarget: '2 0 1 0 1',
  setColor: '1 120 180 240 255',
  setColorHue: '1 180 200 255 255',
  setTexture: '3 background',
  setActive: '1 1',
  setMute: '1 1',
  setSolo: '1 1',
  center: '0 0 0',
  rotate: '30 15 0',
  zoom: '100',
  speed: '1',
  play: '1',
  goto: '2.5',
  fastrewind: '',
  removePointAt: '1 2',
  setId: '1 4',
  setBoundsSourceMode: '2 1',
  setFire: '2 1',
  trig: '3',
  setSpeedF: '2 0.5',
  setTextureActive: '3 background',
  setTextureInactive: '3 background',
  setColorActive: '1 120 180 240 255',
  setColorInactive: '1 80 80 80 255',
  setColorMultiply: '1 255 255 255 128',
}

export function exampleLine(name) {
  return (name + ' ' + exampleArgs[name]).trim()
}

export function preview(line, format) {
  // A Max patch is JSON on the clipboard. Show its message box in the sidebar.
  if (format === 'Max')
    return JSON.parse(snippet(line, format, 1234)).boxes.find(({ box }) => box.maxclass === 'message')
      .box.text
  return snippet(line, format)
}
