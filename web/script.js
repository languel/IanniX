import { defaultColors, defaultTextures } from './resources.js'
import { hsv } from './colors.js'
import { pathPoints } from './vector.js'
import { sampleCurve } from './expressions.js'
import { glyphs } from './glyphs.js'
import { getQuickJS, shouldInterruptAfterDeadline } from 'quickjs-emscripten'

// Only a JSON command list crosses the score VM boundary.
export async function createSession(
  library,
  source,
  values = {},
  seed = Math.floor(Math.random() * 4294967296),
  configure,
) {
  const vm = (await getQuickJS()).newContext()
  vm.runtime.setMemoryLimit(48 * 1024 * 1024)

  function evaluate(code, filename = 'runtime.js') {
    vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 2500))
    const result = vm.evalCode(code, filename)
    if (result.error) {
      const error = result.error.consume((e) => vm.dump(e))
      const line = error?.stack?.match(/score\.iannix:(\d+)/)?.[1]
      throw Error((line ? 'Line ' + line + ' · ' : '') + (error?.message ?? String(error)))
    }
    return result.value.consume((v) => vm.getString(v))
  }
  try {
    evaluate(`
 var mouseX=0,mouseY=0;
 const __ix={commands:[],parameters:[],overrides:${JSON.stringify(values)},mixer:'',ids:new Set(),props:new Map()};
 Math.random=(()=>{let seed=${seed >>> 0};return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}})()
 const iannix= {
 execute(s){
 const line=String(s).trim()
 if(!line)return
 const [name,target,...args]=line.split(/\\s+/)
 const cmd=name.toLowerCase()
 let id=target?.toLowerCase()==='current'?__ix.current:target?.toLowerCase()==='lastcurve'?__ix.curve:target
 if(__ix.ids.has(+id)&&cmd.startsWith('set'))__ix.current=+id
 if(cmd==='clear'){__ix.ids.clear();__ix.props.clear();__ix.max=0;__ix.current=__ix.curve=undefined}
 if(cmd==='add'){
 id=Number.isFinite(+args[0])?+args[0]:(__ix.max||0)+1
 __ix.ids.add(id);__ix.max=Math.max(__ix.max||0,id);__ix.current=id
 if(target.toLowerCase()==='curve')__ix.curve=id
 __ix.commands.push('add '+target+' '+id)
 return id
 }
 if(cmd==='remove'){
 __ix.ids.delete(+id)
 if(+id===__ix.max)__ix.max=Math.max(0,...__ix.ids)
 }
 if(cmd==='setid'&&args.length&&__ix.ids.has(+id)&&!__ix.ids.has(+args[0])){
 const next=+args[0]
 __ix.ids.delete(+id);__ix.ids.add(next)
 __ix.max=Math.max(0,...__ix.ids)
 if(__ix.curve===+id)__ix.curve=next
 __ix.current=next
 for(const [k,v] of __ix.props)if(k.endsWith(' '+id)){__ix.props.delete(k);__ix.props.set(k.split(' ')[0]+' '+next,v)}
 }
 const key=cmd+' '+id
 if(cmd.startsWith('set')){
 if(!args.length&&!/\\s$/.test(String(s)))return __ix.props.get(key)
 __ix.props.set(key,args.length===1&&Number.isFinite(+args[0])?+args[0]:args.join(' '))
 }
 __ix.commands.push(line)
 return __ix.props.get(key)
 },
 ask(category,label,key,value){
 __ix.parameters.push({category,label,key,value});
 globalThis[key]=Object.hasOwn(__ix.overrides,key)?__ix.overrides[key]:value;
 },
 meta(title){__ix.title=String(title)}, restoreMixer(s){__ix.mixer=String(s)}
 };
 var nx=iannix;
 "ready"`)
    evaluate(library + '\n"ready"', 'library.js')
    evaluate(source + '\n"ready"', 'score.iannix')
    const setup = JSON.parse(evaluate(`
 if (typeof askUserForParameters === 'function') askUserForParameters()
 else if (typeof askForParameters === 'function') askForParameters()
 else if (typeof onConfigure === 'function') onConfigure()
 JSON.stringify({ parameters: __ix.parameters, title: __ix.title })`))
    if (configure && setup.parameters.length) {
      const answers = await configure(setup)
      evaluate(`
 for (const [key, value] of Object.entries(JSON.parse(${JSON.stringify(JSON.stringify(answers))}))) {
   globalThis[key] = value
 }
 "ready"`)
    }
    const raw = evaluate(`
 for(const fn of [typeof makeWithScript==='function'?'makeWithScript':'onCreate','madeThroughGUI','madeThroughInterfaces','alterateWithScript']){
 if(typeof globalThis[fn]==='function') globalThis[fn]()
 }
 JSON.stringify({commands:__ix.commands.splice(0),parameters:__ix.parameters,mixer:__ix.mixer})`)
    const result = JSON.parse(raw)
    if (!Array.isArray(result.commands) || result.commands.length > 100000)
      throw Error('Invalid command list')
    return {
      ...result,
      score: parse(result.commands),
      incoming(args) {
        return JSON.parse(
          evaluate(`
 if(typeof onIncomingMessage==='function')onIncomingMessage(...${JSON.stringify(args)})
 else if(typeof onMessage==='function')onMessage(...${JSON.stringify(args)})
 JSON.stringify(__ix.commands.splice(0))`),
        )
      },
      dispose() {
        vm.dispose()
      },
    }
  } catch (e) {
    vm.dispose()
    throw e
  }
}
export async function execute(...args) {
  const session = await createSession(...args)
  try {
    const { commands, parameters, mixer, score } = session
    return { commands, parameters, mixer, score }
  } finally {
    session.dispose()
  }
}

const triple = ([x = 0, y = 0, z = 0]) => [x, y, z].map(Number)
export function parse(commands, existing) {
  const objects = existing?.objects ?? new Map(),
    warnings = new Set(existing?.warnings),
    colors = existing?.colors ?? new Map(defaultColors),
    groups = existing?.groups ?? new Map()
  const view = existing?.view ?? { zoom: 100, center: [0, 0, 0], rotate: [0, 0, 0], speed: 1 }
  const textures = existing?.textures ?? new Map(defaultTextures)
  let background = existing?.background,
    current = objects.get(existing?.current),
    lastCurve = existing?.lastCurve,
    next = existing?.next ?? 1
  // A native cursor holds a pointer to its curve. Reusing the numeric ID
  // for a cursor or trigger must not redirect that pointer (Random 3D lines).
  let spare
  function preserveCurve(id) {
    const curve = objects.get(id)
    if (curve?.type !== 'curve') return
    // Keep generated IDs clear of later explicit additions in this score.
    spare ??= commands.reduce((high, line) => {
      const match = /^\s*(?:add|setid)\s+\S+\s+(\d+)\s*$/i.exec(line)
      return match && Number.isSafeInteger(+match[1]) ? Math.max(high, +match[1] + 1) : high
    }, next)
    while (objects.has(String(spare))) spare++
    const replacement = String(spare++)
    for (const c of objects.values()) if (c.curve === id) c.curve = replacement
    if (lastCurve === id) lastCurve = replacement
    curve.id = replacement
    objects.set(replacement, curve)
    next = Math.max(next, spare)
  }
  const actions = []
  for (const line of commands) {
    const [name, target, ...args] = line.trim().split(/\s+/),
      cmd = name.toLowerCase(),
      nums = args.map(Number)
    if (cmd === 'clear') {
      objects.clear()
      next = 1
      current = lastCurve = undefined
      continue
    }
    if (
      (cmd === 'zoom' && args.length === 1) ||
      (['rotate', 'center'].includes(cmd) && args.length === 3)
    ) {
      const group = groups.get(target) ?? {}
      group[cmd] = cmd === 'zoom' ? nums[0] : triple(nums)
      groups.set(target, group)
      continue
    }
    if (cmd === 'zoom' || cmd === 'speed') {
      view[cmd] = Number(target)
      continue
    }
    if (cmd === 'center' || cmd === 'rotate') {
      view[cmd] = triple([target, ...args])
      continue
    }
    if (cmd === 'registercolor' || cmd === 'registercolorhue') {
      if (nums.length < 3) colors.delete(target)
      else colors.set(target, cmd.endsWith('hue') ? hsv(nums) : nums)
      continue
    }
    if (cmd === 'registertexture') {
      const item = { box: nums.slice(0, 4), file: args.slice(4).join(' ') }
      if (args.length >= 4) textures.set(target, item)
      else textures.delete(target)
      background = textures.get('background')?.file ? textures.get('background') : undefined
      continue
    }
    if (['log', 'goto', 'play', 'stop', 'fastrewind', 'sendmessage', 'trig'].includes(cmd)) {
      actions.push([cmd, target === 'current' ? current?.id : target, ...args])
      continue
    }
    if (cmd === 'add') {
      while (objects.has(String(next))) next++
      const id = !args[0] || args[0] === 'auto' ? String(next++) : args[0]
      if (target.toLowerCase() !== 'curve') preserveCurve(id)
      current = {
        id,
        type: target.toLowerCase(),
        pos: [0, 0, 0],
        points: [[0, 0, 0]],
        params: {},
        speed: 1,
        factor: 1,
        width: 1,
        depth: 0.5,
        size: 1,
        active: true,
        pattern: [1, 0],
      }
      if (current.type === 'curve') lastCurve = id
      objects.set(id, current)
      next = Math.max(+id + 1, next)
      continue
    }
    const alias = target?.toLowerCase()
    const obj = alias === 'current' ? current : objects.get(alias === 'lastcurve' ? lastCurve : target)
    if (obj && objects.has(target)) current = obj
    const targets = obj
      ? [obj]
      : [...objects.values()].filter((o) => o.group === target || target === 'all')
    if (!targets.length) warnings.add(name + ' ' + target)
    for (const o of targets) {
      switch (cmd) {
        case 'remove':
          objects.delete(o.id)
          if (o === current) current = undefined
          if (o.id === lastCurve) lastCurve = undefined
          if (+o.id === next - 1) while (next > 1 && !objects.has(String(next - 1))) next--
          break
        case 'setid': {
          const id = args[0]
          if (objects.has(id)) break
          objects.delete(o.id)
          for (const c of objects.values()) if (c.curve === o.id) c.curve = id
          if (lastCurve === o.id) lastCurve = id
          next = Math.max(next, +id + 1)
          o.id = id
          objects.set(id, o)
          break
        }
        case 'setmute':
        case 'setsolo':
          o[cmd.slice(3)] = !!nums[0]
          break
        case 'setposx':
        case 'setposy':
        case 'setposz':
          o.pos['xyz'.indexOf(cmd.at(-1))] = nums[0]
          break
        case 'settranslate':
          o.pos = o.pos.map((v, i) => v + (nums[i] || 0))
          break
        case 'setresize':
          o.resize = nums.slice(0, 2)
          break
        case 'setresizef':
          o.scale = nums[0]
          break
        case 'setlength':
          o.fixedLength = nums[0]
          break
        case 'setmessageinterval':
          o.interval = nums[0]
          break
        case 'setequationparamlist':
          nums.forEach((n, i) => (o.params['k' + i] = n))
          break
        case 'shiftpoints': {
          const [index, dir] = nums
          const neighbor = index + (dir < 0 ? -1 : 1)
          if (!o.points[index] || !o.points[neighbor] || (dir < 0 && index <= 1)) break
          const delta = triple(o.points[index]).map((v, i) => v - (o.points[neighbor][i] ?? 0))
          o.points.splice(index, 1)
          o.points.forEach((p, i) => {
            if (dir < 0 ? i < index : i >= index)
              for (let j = 0; j < 3; j++) p[j] = (p[j] ?? 0) + delta[j]
          })
          break
        }
        case 'removepointat':
          o.points.splice(nums[0], 1)
          break
        case 'setpointxat':
        case 'setpointyat':
        case 'setpointzat':
          if (o.points[nums[0]]) o.points[nums[0]]['xyz'.indexOf(cmd[8])] = nums[1]
          break
        case 'translatepoint':
        case 'translatepoints':
          o.points.forEach((p, i) => {
            const single = cmd === 'translatepoint'
            if (!single || i === nums[0])
              for (let j = 0; j < 3; j++) p[j] = (p[j] || 0) + (nums[j + Number(single)] || 0)
          })
          break
        case 'setpos':
          o.pos = triple(nums)
          break
        case 'setgroup':
          o.group = args.join(' ')
          break
        case 'setlabel':
          o.label = args.join(' ')
          break
        case 'setcurve':
          o.curve = args[0]?.toLowerCase() === 'lastcurve' ? lastCurve : args[0]
          break
        case 'setfire':
          o.fire = args[0]
          break
        case 'setactive':
          o.active = !!nums[0]
          break
        case 'setpointat':
        case 'setsmoothpointat':
          if (nums[0] >= 0 && nums[0] < 65536)
            o.points[nums[0]] =
              nums.length === 7 ? [nums[1], nums[2], 0, ...nums.slice(3)] : nums.slice(1)
          o.smooth = cmd === 'setsmoothpointat'
          break
        case 'setpointstxt':
          o.text = args.slice(2).join(' ')
          o.points = glyphs(o.text, args[1], nums[0]) ?? []
          if (!o.points.length) warnings.add('No text outline available')
          break
        case 'setpointspath':
          o.points = pathPoints(args.slice(1).join(' '), nums[0])
          break
        case 'setpointslines':
          for (const key of ['equation', 'ellipse', 'text', 'scale', 'resize', 'baseSize', 'smooth'])
            delete o[key]
          o.points = args.slice(1).map((p) =>
            p
              .split(',')
              .filter(Boolean)
              .map((v) => Number(v) * nums[0]),
          )
          break
        case 'setpointsellipse':
          o.ellipse = nums
          break
        case 'setequation':
          o.equation = args.slice(1).join(' ')
          o.polar = args[0] === 'polar'
          break
        case 'setequationparam':
          o.params[args[0]] = nums[1]
          break
        case 'setequationnbpoints':
          o.samples = nums[0]
          break
        case 'settime':
        case 'settimepercent':
          if (Number.isFinite(nums[0])) o.seek = { percent: cmd === 'settimepercent', value: nums[0] }
          break
        case 'setspeed':
          if (args[0]?.startsWith('auto') && nums.at(-1) === 0) break
          o.auto = args[0].startsWith('auto')
          o.speed = nums.at(-1)
          break
        case 'setspeedf':
          o.factor = nums[0]
          break
        case 'setpattern':
          o.pattern = nums.slice(2)
          o.easing = nums[0]
          break
        case 'setelasticity':
        case 'setwidth':
        case 'setdepth':
        case 'setsize':
        case 'settriggeroff':
          o[cmd.slice(3)] = nums[0]
          break
        case 'setcoloractivehue':
        case 'setcolorinactivehue':
        case 'setcolormultiplyhue':
        case 'setcolormultiply':
        case 'setcolorhue':
        case 'setcolor':
        case 'setcoloractive':
        case 'setcolorinactive': {
          const value =
            nums.length >= 3 && nums.every(Number.isFinite)
              ? cmd.endsWith('hue')
                ? hsv(nums)
                : nums
              : args.join(' ')
          if (cmd.includes('multiply')) o.multiply = value
          else if (cmd.includes('inactive')) o.inactive = value
          else {
            o.color = value
            if (cmd === 'setcolor' || cmd === 'setcolorhue') o.inactive = value
          }
          break
        }
        case 'setboundssource':
          o.boundssourcemode = [3]
          o.boundssource = nums
          break
        case 'setboundstarget':
        case 'setboundssourcemode':
        case 'setoffset':
          o[cmd.slice(3)] = nums
          break
        case 'settextureinactive':
          o.inactiveTexture = args[0] ?? ''
          break
        case 'settexture':
          o.inactiveTexture = args[0] ?? ''
        case 'settextureactive':
          o.texture = args[0] ?? ''
          break
        case 'setmessage':
          o.message = args.join(' ')
          break
        default:
          warnings.add(name)
      }
    }
  }
  for (const o of objects.values()) {
    if (o.equation) sampleCurve(o)
  }
  return {
    objects,
    actions,
    view,
    background,
    textures,
    warnings: [...warnings],
    current: current?.id,
    lastCurve,
    next,
    colors,
    groups,
  }
}
