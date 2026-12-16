const paper = document.querySelector('#paper')
const heartPath = 'M50 91 C37 79 4 58 4 31 C4 3 38 1 50 23 C62 1 96 3 96 31 C96 58 63 79 50 91Z'
const heart = '<svg class="heart" viewBox="0 0 100 100" aria-hidden="true"><path d="' + heartPath + '"/></svg>'

export function sample() {
  paper.className = 'paper sample'
  paper.setAttribute('aria-label', 'A black cat and a white cat posing together in four snapshots')
  paper.innerHTML = Array.from({ length:4 }, (_, i) =>
    '<div class="frame" style="--pos:' + (i * 100 / 3) + '%">' + (i === 0 ? heart : '') + '</div>'
  ).join('')
}

function cell(src, side, index) {
  const el = document.createElement('div')
  el.className = 'cell'
  if (src) {
    const img = new Image()
    img.alt = side + ' pose ' + (index + 1)
    img.src = src
    el.append(img)
  }
  return el
}

export function render(left, right, video = null, active = -1) {
  paper.className = 'paper'
  paper.removeAttribute('aria-label')
  paper.replaceChildren()
  for (let i = 0; i < 4; i++) {
    const frame = document.createElement('div')
    frame.className = 'frame'
    const a = cell(left[i], 'Left', i)
    const b = cell(right[i], 'Right', i)
    frame.append(a, b)
    if (i === 0 && left[i] && right[i]) frame.insertAdjacentHTML('beforeend', heart)
    if (i === active) {
      const current = left[i] ? b : a
      current.classList.add('live')
      if (video) {
        current.append(video)
        if (i === 0) frame.insertAdjacentHTML('beforeend', heart.replace('class="heart"', 'class="heart guide"'))
      }
      if (!left[i]) b.innerHTML = '<span class="wait-label">their half</span>'
      frame.insertAdjacentHTML('beforeend', '<div class="marker">' + (i+1) + '/4</div><div class="count"></div>')
    }
    paper.append(frame)
  }
}

export function flash(index) {
  paper.children[index].classList.add('flash')
}

// Use the same square center crop for the mirrored preview, prints and uploads.
export function snapshot(source, mirror) {
  const width = source.videoWidth || source.naturalWidth
  const height = source.videoHeight || source.naturalHeight
  if (!width || !height) throw new Error('Empty image')
  const size = Math.min(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 560
  const ctx = canvas.getContext('2d', { willReadFrequently:true })
  if (mirror) { ctx.translate(560, 0); ctx.scale(-1, 1) }
  ctx.drawImage(source, (width-size)/2, (height-size)/2, size, size, 0, 0, 560, 560)
  const pixels = ctx.getImageData(0, 0, 560, 560)
  const p = pixels.data
  for (let i = 0; i < p.length; i += 4) {
    const gray = .213*p[i] + .715*p[i+1] + .072*p[i+2]
    p[i] = p[i+1] = p[i+2] = (gray - 128) * 1.1 + 128
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL('image/jpeg', .9)
}

export async function fromFile(file) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return snapshot(image, false)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function download() {
  const images = [...paper.querySelectorAll('img')]
  await Promise.all(images.map(img => img.decode()))
  const canvas = document.createElement('canvas')
  canvas.width = 1256
  canvas.height = 2500
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fffefa'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  images.forEach((image, i) => ctx.drawImage(image, 68 + i%2 * 560, 68 + Math.floor(i/2) * 601, 560, 560))
  ctx.translate(628, 483)
  ctx.rotate(-Math.PI/30)
  ctx.translate(-50, -50)
  ctx.fillStyle = '#dc3028'
  ctx.fill(new Path2D(heartPath))
  const a = document.createElement('a')
  a.href = canvas.toDataURL('image/png')
  a.download = 'other-half.png'
  a.click()
}

export function printer() {
  const printer = document.createElement('div')
  printer.className = 'printer'
  printer.innerHTML = `
    <div class="rail"></div><div class="rail"></div>
    <div class="casing"><b>other half</b><i></i></div>
    <div class="feed"></div>
    <div class="tray"></div>`
  paper.replaceWith(printer)
  printer.querySelector('.feed').append(paper)
}
