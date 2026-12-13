import { WorkletSynthesizer } from 'spessasynth_lib'
import processor from 'spessasynth_lib/dist/spessasynth_processor.min.js?url'
import soundfont from 'generaluser/GeneralUser.sf2?url'
export async function createSynth(context, bank) {
  const buffer = bank
    ? await bank.arrayBuffer()
    : await fetch(soundfont).then((r) => {
        if (!r.ok) throw Error('GeneralUser GS could not be loaded')
        return r.arrayBuffer()
      })
  await context.audioWorklet.addModule(processor)
  const synth = new WorkletSynthesizer(context)
  const gain = context.createGain()
  synth.connect(gain)
  gain.connect(context.destination)
  try {
    await synth.soundBankManager.addSoundBank(buffer, 'score')
    await synth.isReady
    return { synth, gain }
  } catch (err) {
    gain.disconnect()
    synth.destroy()
    throw err
  }
}
