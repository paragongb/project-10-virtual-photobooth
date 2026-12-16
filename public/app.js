import * as strip from './strip.js'
import * as music from './music.js'
import * as sessions from './sessions.js'

const $ = selector => document.querySelector(selector)
const main = $('main')
const actions = $('#actions')
const aside = $('#aside')
const fileInput = $('#photos')
const heading = $('h1')
const title = '4 poses <br>1 song <br>2 cities'
const waiting = 'Your half <br>is waiting'
const video = Object.assign(document.createElement('video'), { autoplay:true, muted:true, playsInline:true })
let session, left = [], right = [], guest = false
let noticeTimer, poll, animation, cameraAttempt = 0

function notice(text) {
  clearTimeout(noticeTimer)
  $('#notice').textContent = text
  noticeTimer = setTimeout(() => { $('#notice').textContent = '' }, 4200)
}

function button(label, handler, icon, primary = false) {
  const el = document.createElement('button')
  el.className = primary ? 'primary' : 'text-link'
  if (icon) el.innerHTML = '<svg aria-hidden="true"><use href="#' + icon + '"/></svg>'
  el.append(label)
  el.onclick = handler
  return el
}
const primary = (label, handler, icon) => button(label, handler, icon, true)

function controls(parent, ...buttons) {
  const row = document.createElement('div')
  row.className = 'controls'
  row.append(...buttons)
  parent.append(row)
  return row
}

function stage(name, text, description = '', musicVisible = false) {
  main.dataset.stage = name
  heading.innerHTML = text
  actions.replaceChildren()
  aside.replaceChildren()
  aside.hidden = true
  $('#music').hidden = !musicVisible
  if (description) {
    const p = document.createElement('p')
    p.textContent = description
    actions.append(p)
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    heading.animate([{opacity:.1,transform:'translateY(5px)'},{opacity:1,transform:'none'}], {duration:300})
  }
}

function home() {
  location.replace(location.origin + '/')
}

function help() { $('#help').showModal() }
function landing() {
  if (guest) {
    stage('join', waiting, 'Match the poses on the left. Your four photos will fill the right half.', true)
    strip.render(left, right)
  } else {
    stage('home', title, '', true)
    strip.sample()
  }
  controls(actions, primary(guest ? 'Join booth' : 'Start booth', setup, 'camera'),
    button('How it works', help)).className = 'stack'
}

function stopCamera() {
  cameraAttempt++
  video.srcObject?.getTracks().forEach(track => track.stop())
  video.srcObject = null
}

function photos() { return guest ? right : left }
function render(live = false) {
  strip.render(left, right, live ? video : null, photos().length)
}

async function setup() {
  stopCamera()
  music.stop()
  photos().length = 0
  render()
  if (!crypto.subtle) {
    stage('error', 'Secure link <br>needed', 'Open the booth over HTTPS or localhost to use the camera and encrypted links.')
    controls(actions, button('Back', landing))
    return
  }
  stage('camera', 'Get ready', 'Allow camera access to see your half of the strip.')
  const attempt = cameraAttempt
  choices()
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio:false, video:{facingMode:'user', width:{ideal:1280}, height:{ideal:960}}
    })
    if (attempt !== cameraAttempt) {
      stream.getTracks().forEach(track => track.stop())
      return
    }
    video.srcObject = stream
    render(true)
    await video.play()
    if (attempt !== cameraAttempt) return
    stage('ready', guest ? waiting : 'Strike a <br>pose', 'You’ll get a countdown before each of the four shots.', true)
    controls(actions, primary('Start timer', capture, 'camera'))
    choices()
  } catch (error) {
    if (attempt !== cameraAttempt) return
    stopCamera()
    render()
    const message = error.name === 'NotAllowedError' ? 'Allow camera access in your browser, or choose four photos instead.' :
      'We couldn’t start your camera. Try again or choose four photos to fill your half.'
    stage('camera', 'Camera <br>unavailable', message)
    controls(actions, primary('Try again', setup, 'camera'))
    choices()
  }
}

function choices() {
  controls(actions, button('Choose photos', () => fileInput.click()), button('Back', () => {
    stopCamera()
    photos().length = 0
    music.stop()
    landing()
  }))
}

fileInput.onchange = async () => {
  const files = Array.from(fileInput.files)
  fileInput.value = ''
  if (!files.length) return
  if (files.length > 4 - photos().length) return notice('Choose up to ' + (4 - photos().length) + ' more photos.')
  stopCamera()
  music.stop()
  stage('upload', 'Developing <br>photos')
  try {
    for (const file of files) {
      photos().push(await strip.fromFile(file))
      render()
    }
  } catch { notice('Couldn’t read that photo. Try a JPEG or PNG.') }
  if (photos().length === 4) return review()
  stage('upload', photos().length + ' of 4 <br>poses', 'Choose the remaining photos in the order you want them to appear.')
  controls(actions, primary('Add photos', () => fileInput.click()), button('Start over', setup))
}

function capture() {
  stage('capture', guest ? waiting : title, '', true)
  controls(actions, button('Cancel', setup))
  music.start()
  const started = performance.now()
  function tick() {
    if (main.dataset.stage !== 'capture') return
    const elapsed = (performance.now() - started) / 1000
    music.progress(elapsed)
    const index = photos().length
    const remaining = (index + 1) * music.beat - elapsed
    const count = $('.count')
    const number = Math.min(3, Math.max(0, Math.ceil(remaining - .4)))
    const show = remaining > 3.4 ? '' : number || ''
    if (count.textContent !== String(show)) {
      count.textContent = show
      if (show && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        count.animate([{opacity:0, scale:1.18},{opacity:1,scale:1}], {duration:180})
      }
    }
    if (remaining <= .4) {
      if (video.readyState < 2 || video.srcObject?.getVideoTracks()[0]?.readyState !== 'live') {
        setup()
        notice('The camera stopped. Please try again.')
        return
      }
      photos().push(strip.snapshot(video, true))
      music.click()
      render(index < 3)
      strip.flash(index)
      if (index === 3) {
        stopCamera()
        setTimeout(() => {
          if (main.dataset.stage !== 'capture') return
          music.stop()
          if (guest) review()
          else save()
        }, 420)
        return
      }
    }
    animation = requestAnimationFrame(tick)
  }
  animation = requestAnimationFrame(tick)
}

function review() {
  stage('review', guest ? 'Both halves <br>together' : 'Your four <br>poses',
    guest ? 'Printing saves the finished strip for both of you.' : 'Ready to share your half?')
  controls(actions, primary(guest ? 'Print strip' : 'Create link', save), button('Retake', setup))
}

async function save() {
  music.unlock()
  stage('saving', guest ? 'Printing <br>your strip' : 'Developing <br>your half', 'Saving your photos…')
  try {
    const minimum = new Promise(resolve => setTimeout(resolve, 750))
    if (guest) {
      await sessions.finish(session, right)
      await minimum
      printStrip()
    } else {
      session = await sessions.create(left)
      history.replaceState(null, '', sessions.link(session, 'mine'))
      await minimum
      share()
    }
  } catch (error) {
    if (error.status === 409) return openLink()
    if (error.status === 404) return unavailable(error)
    const message = error.status === 503 ? 'Photo sharing isn’t set up yet. The site owner needs to connect storage on Vercel.' :
      error.status === 413 ? 'These photos are too large to share. Try another set.' :
      'Your photos are still on this screen. Check your connection and try saving again.'
    stage('error', 'Still here', message)
    controls(actions, primary('Try again', save), button('Retake', setup))
  }
}

function share() {
  stage('share', 'Your half <br>is ready', 'Send this link to your other half. They’ll see your poses and finish each photo from their room.')
  const input = document.createElement('input')
  input.className = 'link'
  input.readOnly = true
  input.setAttribute('aria-label', 'Invitation link')
  input.value = sessions.link(session)
  input.onclick = () => input.select()
  const send = primary('Send the link', async () => {
    if (navigator.share) {
      try { await navigator.share({ title:'Finish our photo strip', url:input.value }); return }
      catch (error) { if (error.name === 'AbortError') return }
    }
    try {
      await navigator.clipboard.writeText(input.value)
      notice('Link copied. Send it to your other half.')
    } catch {
      input.select()
      notice('Copy the selected link to share your strip.')
    }
  }, 'link')
  controls(actions, send, button('Retake', () => {
    clearTimeout(poll)
    session = null
    history.replaceState(null, '', '/')
    setup()
  }))
  const note = document.createElement('small')
  note.className = 'note'
  note.textContent = ['localhost','127.0.0.1'].includes(location.hostname) ?
    'Local preview. This link only works on this computer.' :
    'Anyone with this link can view and finish the strip for 7 days.'
  actions.append(input, note)
  const current = session
  async function watch() {
    if (current !== session || main.dataset.stage !== 'share') return
    try {
      if (!document.hidden && await sessions.complete(current)) {
        const photos = await sessions.load(current)
        if (current !== session) return
        right = photos.right
        return printStrip()
      }
    } catch (error) {
      if (error.status === 404 && current === session) return unavailable(error)
    }
    if (current === session) poll = setTimeout(watch, 3500)
  }
  poll = setTimeout(watch, 3500)
}

function printStrip() {
  strip.render(left, right)
  strip.printer()
  replay()
}

function replay() {
  stage('printing', 'Printing <br>your strip')
  const printer = $('.printer')
  printer.classList.remove('run')
  void printer.offsetWidth
  printer.classList.add('run')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!reduced) {
    for (const ms of [320, 900, 1480, 2060]) setTimeout(() => music.click(.54, 820, .065), ms)
    setTimeout(() => music.click(.15, 340, .28), 2930)
  }
  setTimeout(() => {
    stage('done', 'Your strip <br>is ready')
    controls(actions, primary('Save strip', async () => {
      try { await strip.download() } catch { notice('Couldn’t save the image. Please try again.') }
    }, 'download'), button('Print again', () => { music.unlock(); replay() }))
    aside.hidden = false
    aside.innerHTML = '<p>You can both download this strip from the original link for 7 days after printing.</p>'
    aside.append(button('Start a new booth', home))
  }, reduced ? 10 : 3300)
}

function unavailable(error) {
  const missing = error.status === 404
  stage('error', missing ? 'Strip expired' : 'Can’t open <br>this strip',
    missing ? 'This link has expired or no longer exists.' : 'Check your connection and make sure the whole link was copied.')
  controls(actions, primary('New booth', home), button('Try again', openLink))
  strip.sample()
}

async function openLink() {
  stage('loading', 'Opening <br>your strip')
  try {
    session = sessions.parseLink()
    ;({left, right} = await sessions.load(session))
    guest = !session.mine
    if (right.length) return printStrip()
    strip.render(left, right)
    if (guest) landing()
    else share()
  } catch (error) { unavailable(error) }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && main.dataset.stage === 'capture') {
    cancelAnimationFrame(animation)
    stopCamera()
    music.stop()
    photos().length = 0
    landing()
    notice('Stay in the booth during the countdown. Try again when you’re ready.')
  }
})
window.addEventListener('pagehide', stopCamera)
window.addEventListener('hashchange', () => location.reload())
if (location.hash) openLink()
else landing()
