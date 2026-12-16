const song = document.querySelector('#song')
const play = document.querySelector('#play')
const lyrics = document.querySelector('#lyrics')
const bars = [...document.querySelectorAll('.progress i')]
const lines = [
  'Last Christmas <br>I gave you my <br>heart',
  'But the very <br>next day you <br>gave it away',
  'This year <br>to save me from <br>tears',
  "I’ll give it to <br>someone <br>special"
]
export const beat = 4.24
let recording = false
let context
let preview

function controls() {
  const audible = !song.paused && !song.muted
  const icon = recording ? (song.muted ? 'silent' : 'sound') : (song.paused ? 'triangle' : 'pause')
  play.querySelector('use').setAttribute('href', '#' + icon)
  play.setAttribute('aria-label', (recording ? song.muted ? 'Unmute' : 'Mute' : song.paused ? 'Play' : 'Pause') + ' music')
  document.querySelector('#music').classList.toggle('playing', audible)
}

export function progress(time) {
  const position = time / beat
  const line = lines[Math.min(3, Math.floor(position))]
  if (lyrics.dataset.line !== line) {
    lyrics.dataset.line = line
    lyrics.innerHTML = line
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      lyrics.animate([{opacity:.35, transform:'translateY(4px)'}, {opacity:1,transform:'none'}], {duration:230})
    }
  }
  bars.forEach((bar, i) => bar.style.setProperty('--fill', Math.min(100, Math.max(0,(position-i)*100)) + '%'))
}

play.onclick = async () => {
  if (recording) {
    song.muted = !song.muted
  } else if (song.paused) {
    song.muted = false
    try { await song.play() } catch { return }
    function tick() {
      if (song.paused || recording) return
      progress(song.currentTime)
      preview = requestAnimationFrame(tick)
    }
    tick()
  } else song.pause()
  controls()
}

song.onended = () => {
  if (!recording) stop()
}

export function stop() {
  cancelAnimationFrame(preview)
  recording = false
  song.pause()
  song.currentTime = 0
  progress(0)
  controls()
}

export function start() {
  stop()
  recording = true
  unlock()
  song.play().then(controls, controls)
}

export function unlock() {
  if (!window.AudioContext) return
  context ??= new AudioContext()
  context.resume().catch(() => {})
}

// Short filtered noise bursts for shutter, feed rollers and the paper drop.
export function click(duration = .08, pitch = 1800, volume = .14) {
  if (!context || context.state !== 'running' || song.muted) return
  const buffer = context.createBuffer(1, context.sampleRate * duration, context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  const noise = context.createBufferSource()
  noise.buffer = buffer
  const filter = context.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = pitch
  const gain = context.createGain()
  gain.gain.setValueAtTime(volume, context.currentTime)
  gain.gain.exponentialRampToValueAtTime(.001, context.currentTime + duration)
  noise.connect(filter).connect(gain).connect(context.destination)
  noise.start()
}
