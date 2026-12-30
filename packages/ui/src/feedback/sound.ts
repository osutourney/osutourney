/*
 * Synthesized sounds, after miliastry-ui: nothing to download. The browser only
 * lets them play after the person has touched the page.
 */
type Note = { freq: number; at?: number; length?: number; to?: number; gain?: number; wave?: OscillatorType }

const chord = (freqs: number[], step: number, length: number): Note[] =>
  freqs.map((freq, index) => ({ freq, at: index * step, length }))

const TUNES = {
  click: [{ freq: 520, length: 0.04 }],
  select: [{ freq: 700, to: 900, length: 0.05 }],
  "toggle-on": [{ freq: 520, to: 780, length: 0.08 }],
  "toggle-off": [{ freq: 620, to: 380, length: 0.08 }],
  tab: [{ freq: 880, length: 0.03, gain: 0.7 }],
  "dialog-open": chord([392, 587], 0.05, 0.1),
  "dialog-close": chord([587, 392], 0.04, 0.07),
  "drawer-open": [{ freq: 260, to: 520, length: 0.16 }],
  "drawer-close": [{ freq: 520, to: 240, length: 0.13 }],
  notify: chord([784, 988], 0.08, 0.11),
  success: chord([523, 659, 784], 0.08, 0.1),
  error: [
    { freq: 220, length: 0.12, wave: "square", gain: 0.5 },
    { freq: 165, at: 0.11, length: 0.18, wave: "square", gain: 0.5 },
  ],
} satisfies Record<string, Note[]>

export type Sound = keyof typeof TUNES

const LEVELS: Record<string, number> = { low: 0.4, medium: 1, high: 2 }

let context: AudioContext | undefined

export function playSound(name: Sound, volume = 0.06) {
  if (typeof document === "undefined" || typeof AudioContext === "undefined") return
  const { sound, volume: level = "medium" } = document.documentElement.dataset
  if (sound === "off") return
  // Before the first gesture the browser warns and stays silent.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
  context ??= new AudioContext()
  for (const note of TUNES[name] as Note[]) {
    const start = context.currentTime + (note.at ?? 0)
    const length = note.length ?? 0.08
    const oscillator = context.createOscillator()
    oscillator.type = note.wave ?? "sine"
    oscillator.frequency.setValueAtTime(note.freq, start)
    if (note.to) oscillator.frequency.exponentialRampToValueAtTime(note.to, start + length)
    const gain = context.createGain()
    gain.gain.setValueAtTime(volume * (LEVELS[level] ?? 1) * (note.gain ?? 1), start)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + length)
  }
}
