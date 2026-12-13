const midi = (x) => Math.min(127, Math.max(0, Math.trunc(x || 0)))
export function mixerState(raw = '') {
  const values = raw.split(',').map(Number)
  const valid = values.length === 67 && values[0] === 1 && values.every(Number.isFinite)
  const channels = Array.from({ length: 16 }, (_, i) => {
    const [voice, level, pan, flags] = valid ? values.slice(3 + 4 * i) : [0, 100, 64, 0]
    return {
      voice: Math.max(0, Math.min(128, Math.trunc(voice))),
      level: midi(level),
      pan: midi(pan),
      mute: !!(flags & 1),
      solo: !!(flags & 2),
      program: 0,
      gain: 127,
      balance: 64,
    }
  })
  return { channels, reverb: valid ? midi(values[1]) : 40, chorus: valid ? midi(values[2]) : 0 }
}
export class AudioPreview {
  constructor() {
    this.restore()
  }
  timers = new Map()
  enabled = false
  volume = 0.6
  restore(raw) {
    this.panic()
    Object.assign(this, mixerState(raw))
    this.apply()
  }
  serialize() {
    return [
      1,
      this.reverb,
      this.chorus,
      ...this.channels.flatMap((c) => [c.voice, c.level, c.pan, +c.mute + 2 * c.solo]),
    ].join(',')
  }
  async enable(on, bank) {
    if (on) {
      this.ctx ??= new AudioContext()
      await this.ctx.resume()
      if (!this.synth || bank) {
        const next = await (await import('./synth.js')).createSynth(this.ctx, bank)
        this.panic()
        this.gain?.disconnect()
        this.synth?.destroy()
        Object.assign(this, next)
      }
    } else this.panic()
    this.enabled = on
    this.apply()
  }
  apply() {
    if (!this.synth) return
    this.gain.gain.value = this.volume
    const solo = this.channels.some((c) => c.solo)
    this.channels.forEach((c, i) => {
      const silent = c.mute || (solo && !c.solo)
      if (silent && !c.silent) this.synth.controllerChange(i, 120, 0)
      c.silent = silent
      this.synth.programChange(i, c.voice ? c.voice - 1 : c.program)
      for (const [cc, val] of [
        [7, silent ? 0 : (c.gain * c.level) / 127],
        [10, c.balance + c.pan - 64],
        [91, this.reverb],
        [93, this.chorus],
      ]) {
        this.synth.controllerChange(i, cc, midi(val))
      }
    })
  }
  panic() {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
    this.synth?.stopAll(true)
    if (this.output && this.output.state !== 'disconnected') {
      this.output.clear()
      for (let ch = 0; ch < 16; ch++) this.output.send([176 + ch, 123, 0])
    }
  }
  message(url, args) {
    const [channel, a, b, duration] = args.map(Number)
    const i = channel - 1,
      ch = this.channels[i]
    if (!ch) return
    const cmd = url.split('/').pop()
    const f = cmd.endsWith('f') ? 127 : 1
    const external = !url.startsWith('midi://internal/')
    const out = external ? this.output : null
    switch (cmd.replace(/f$/, '')) {
      case 'note':
        this.note(channel, midi(a * f), midi(b * f), duration, external)
        break
      case 'cc':
        out?.send([176 + i, midi(a), midi(b * f)])
        if (a === 7 || a === 10) {
          ch[a === 7 ? 'gain' : 'balance'] = midi(b * f)
          this.apply()
        } else this.synth?.controllerChange(i, midi(a), midi(b * f))
        break
      case 'pgm':
        ch.program = midi(a * f)
        out?.send([192 + i, ch.program])
        if (!ch.voice) this.synth?.programChange(i, ch.program)
        break
      case 'bend': {
        const value = Math.max(0, Math.min(16383, Math.trunc(a * f)))
        out?.send([224 + i, value & 127, value >> 7])
        this.synth?.pitchWheel(i, value)
        break
      }
    }
  }
  note(channel, note, velocity = 80, duration = 0.35, external = true) {
    const i = channel - 1,
      ch = this.channels[i]
    if (!ch || ![note, velocity, duration].every(Number.isFinite)) return
    const key = midi(note),
      vel = midi(velocity)
    if (external && this.output && this.output.state !== 'disconnected') {
      this.output.send([(vel ? 144 : 128) + i, key, vel])
      if (vel && duration > 0) this.output.send([128 + i, key, 0], performance.now() + duration * 1000)
    }
    if (!this.enabled || ch.silent) return
    const token = i * 128 + key
    clearTimeout(this.timers.get(token))
    this.timers.delete(token)
    if (!vel) {
      this.synth.noteOff(i, key)
      return
    }
    this.synth.noteOn(i, key, vel)
    this.activity?.(i)
    if (duration > 0)
      this.timers.set(
        token,
        setTimeout(
          () => {
            this.timers.delete(token)
            this.synth.noteOff(i, key)
          },
          Math.min(2147483647, duration * 1000),
        ),
      )
  }
}
