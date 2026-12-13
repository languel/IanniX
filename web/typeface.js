import opentype from 'opentype.js'
import arimo from '@fontsource/arimo/files/arimo-latin-400-normal.woff?url'
import { setTypeface } from './glyphs.js'

// Load the same local outline data in the script worker and in the editor.
export const ready = (async () => {
  try {
    const response = await fetch(arimo)
    if (response.ok) setTypeface(opentype.parse(await response.arrayBuffer()))
  } catch (e) {
    console.warn('Using browser text outlines', e.message)
  }
})()
