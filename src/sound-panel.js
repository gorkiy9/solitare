import './sound-panel.css'
import { DEFAULTS, KINDS, RANGES, sanitize, save, settings } from './sound-settings.js'
import { FILES, play, unlock } from './sound.js'

const TABS = { lift: 'Поднятие', slide: 'Перенос' }
const percent = (v) => `${Math.round(v * 100)}%`
const FIELDS = [
  ['volume', 'Громкость', (v, kind) => percent(v / DEFAULTS[kind].volume)],
  ['tone', 'Звонкость', (v) => (v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} кГц` : `${Math.round(v)} Гц`)],
  ['body', 'Низкие частоты', (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${String(Math.abs(v)).replace('.', ',')} дБ`],
  ['pitch', 'Высота', percent],
  ['attack', 'Мягкость начала', (v) => `${Math.round(v)} мс`],
  ['length', 'Длительность', percent],
  ['spread', 'Случайный разброс', percent],
]

// the ear hears pitch in octaves, so the tone slider moves in octaves too
const [LOW, HIGH] = RANGES.tone
const toSlider = (key, v) => (key === 'tone' ? Math.log(v / LOW) / Math.log(HIGH / LOW) : v)
const fromSlider = (key, v) => (key === 'tone' ? LOW * (HIGH / LOW) ** v : v)

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

export function openPanel() {
  let kind = KINDS[0]
  const refreshers = []
  const refresh = () => refreshers.forEach((run) => run())
  const listen = (take) => {
    unlock()
    play(kind, { take })
  }

  function slider(key, label, format, owner) {
    const [min, max, step] = key === 'tone' ? [0, 1, 0.005] : RANGES[key]
    const id = `sound-${key}`
    const input = el('input', { type: 'range', id, min, max, step })
    const value = el('output', { htmlFor: id })
    const show = () => {
      const v = owner()[key]
      input.value = toSlider(key, v)
      value.textContent = format(v, kind)
      input.setAttribute('aria-valuetext', value.textContent)
    }
    input.addEventListener('input', () => {
      owner()[key] = fromSlider(key, Number(input.value))
      value.textContent = format(owner()[key], kind)
      input.setAttribute('aria-valuetext', value.textContent)
      save()
    })
    input.addEventListener('change', () => listen())
    refreshers.push(show)
    return el('div', { className: 'sound-row' }, el('label', { htmlFor: id, textContent: label }), value, input)
  }

  const tabs = KINDS.map((k) => {
    const tab = el('button', { type: 'button', id: `sound-tab-${k}`, textContent: TABS[k] })
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-controls', 'sound-page')
    tab.addEventListener('click', () => select(k))
    return tab
  })
  const list = el('div', { className: 'sound-tabs' }, ...tabs)
  list.setAttribute('role', 'tablist')
  list.setAttribute('aria-label', 'Действие с картой')
  list.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    select(KINDS[(KINDS.indexOf(kind) + step + KINDS.length) % KINDS.length])
    tabs[KINDS.indexOf(kind)].focus()
  })

  const takes = el('div', { className: 'sound-takes' }, ...FILES.lift.map((_, i) => {
    const b = el('button', { type: 'button', textContent: i + 1, ariaLabel: `Прослушать вариант ${i + 1}` })
    b.addEventListener('click', () => listen(i))
    return b
  }))
  const random = el('button', { type: 'button', className: 'sound-play', textContent: 'Прослушать' })
  random.addEventListener('click', () => listen())
  const reset = el('button', { type: 'button', textContent: 'Сбросить вкладку' })
  reset.addEventListener('click', () => {
    Object.assign(settings[kind], DEFAULTS[kind])
    save()
    refresh()
    listen()
  })

  const page = el('div', { id: 'sound-page', className: 'sound-page' },
    ...FIELDS.map(([key, label, format]) => slider(key, label, format, () => settings[kind])),
    ...(FILES.lift.length > 1 ? [el('div', { className: 'sound-row' }, el('span', { textContent: 'Варианты записи' }), takes)] : []),
    el('div', { className: 'sound-actions' }, random, reset))
  page.setAttribute('role', 'tabpanel')

  const copy = el('button', { type: 'button', textContent: 'Скопировать настройки' })
  let copied
  copy.addEventListener('click', async () => {
    const done = await navigator.clipboard.writeText(JSON.stringify(sanitize(settings), null, 2)).then(() => true, () => false)
    copy.textContent = done ? 'Скопировано' : 'Браузер не дал скопировать'
    clearTimeout(copied)
    copied = setTimeout(() => (copy.textContent = 'Скопировать настройки'), 1600)
  })

  const close = el('button', { type: 'button', className: 'sound-close', ariaLabel: 'Закрыть настройки звука', textContent: '×' })
  const head = el('header', {}, el('h2', { id: 'sound-title', textContent: 'Настройки звука' }), close)
  const panel = el('section', { className: 'sound-panel' }, head, list, page,
    el('footer', {}, slider('master', 'Общая громкость', percent, () => settings), copy))
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-labelledby', 'sound-title')
  close.addEventListener('click', () => panel.remove())

  // the window can be moved off the cards by its header
  let grip = null
  const at = { x: 0, y: 0 }
  head.addEventListener('pointerdown', (e) => {
    if (grip || e.target === close || e.button !== 0) return
    const r = panel.getBoundingClientRect()
    grip = { id: e.pointerId, x: e.clientX - at.x, y: e.clientY - at.y, left: r.left - at.x, top: r.top - at.y, w: r.width }
    head.setPointerCapture(e.pointerId)
  })
  head.addEventListener('pointermove', (e) => {
    if (grip?.id !== e.pointerId) return
    // the header always stays reachable
    at.x = Math.min(innerWidth - 80 - grip.left, Math.max(80 - grip.w - grip.left, e.clientX - grip.x))
    at.y = Math.min(innerHeight - 48 - grip.top, Math.max(-grip.top, e.clientY - grip.y))
    panel.style.transform = `translate(${at.x}px, ${at.y}px)`
  })
  const drop = () => (grip = null)
  head.addEventListener('pointerup', drop)
  head.addEventListener('pointercancel', drop)
  addEventListener('resize', () => {
    at.x = at.y = 0
    panel.style.transform = ''
  })

  function select(next) {
    kind = next
    tabs.forEach((tab, i) => {
      const on = KINDS[i] === kind
      tab.setAttribute('aria-selected', on)
      tab.tabIndex = on ? 0 : -1
    })
    page.setAttribute('aria-labelledby', `sound-tab-${kind}`)
    refresh()
  }
  select(kind)
  document.body.append(panel)
}
