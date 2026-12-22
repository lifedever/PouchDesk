// PouchDesk 官网交互（中英文共用）：版本号和下载按钮、录屏进入视口才加载和播放、拷贝命令、记住语言
const base = new URL('..', document.currentScript.src)
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

// 语言：手动切换过就记下，中文页不再按系统语言自动跳转
for (const a of document.querySelectorAll('[data-lang-switch]')) {
  a.addEventListener('click', () => { try { localStorage.setItem('pd-lang', a.dataset.langSwitch) } catch {} })
}
try { if (!localStorage.getItem('pd-lang')) localStorage.setItem('pd-lang', document.documentElement.lang) } catch {}

// 下拉（语言、下载）：按钮 + popover，按钮的 aria-expanded 跟着开关。不支持锚点定位时按按钮的位置摆（右边对齐，下面放不下翻到上面，
// 滚动、改窗口大小时跟着挪）；不支持 popover 时（html.no-popover，head 里标的）自己开关：点按钮、点外面、Esc。点了里面的链接就收起
function dropdown(button, menu, root) {
  if (document.documentElement.classList.contains('no-popover')) {
    const set = (open) => {
      menu.classList.toggle('is-open', open)
      button.setAttribute('aria-expanded', String(open))
    }
    button.addEventListener('click', () => set(!menu.classList.contains('is-open')))
    document.addEventListener('click', (e) => { if (!root.contains(e.target)) set(false) })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu.classList.contains('is-open')) { set(false); button.focus() }
    })
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) set(false) })
    return
  }
  const anchored = window.CSS?.supports?.('position-area: block-end') ?? false
  const place = () => {
    const r = button.getBoundingClientRect()
    const h = menu.offsetHeight
    const below = r.bottom + 8 + h <= innerHeight || r.top - 8 - h < 0
    menu.style.top = `${below ? r.bottom + 8 : r.top - 8 - h}px`
    menu.style.right = `${Math.max(8, document.documentElement.clientWidth - r.right)}px`
  }
  menu.addEventListener('toggle', (e) => {
    const open = e.newState === 'open'
    button.setAttribute('aria-expanded', String(open))
    if (open && !anchored) place()
  })
  if (!anchored) {
    const follow = () => { if (menu.matches(':popover-open')) place() }
    addEventListener('resize', follow)
    addEventListener('scroll', follow, { passive: true })
  }
  menu.addEventListener('click', (e) => { if (e.target.closest('a') && menu.matches(':popover-open')) menu.hidePopover() })
}

const langButton = document.querySelector('.nav-lang[popovertarget]')
const langMenu = document.getElementById('lang-menu')
if (langButton && langMenu) dropdown(langButton, langMenu, langButton.closest('.lang-switch'))

// 下载（template.mjs downloadButtons）：左边按钮下载这台电脑系统的版本，右边箭头展开全部版本（各带版本号）。
// 读 latest.json（Mac，和电脑端检查更新同一个文件）、latest-windows.json（x64、ARM64 两个包）；还没发过版的保持灰的
for (const more of document.querySelectorAll('.dl-more')) {
  const menu = document.getElementById(more.getAttribute('popovertarget'))
  if (menu) dropdown(more, menu, more.closest('.dl'))
}
const onWindows = /Windows/i.test(navigator.userAgent)
const builds = {} // mac / mac-intel / windows-x64 / windows-arm64 → { url, version }
let windowsArm = false
let macArch
// Safari can report Intel on Apple silicon. Offer the two named links if unsure.
function chooseMac(button) {
  const more = button.closest('.dl').querySelector('.dl-more')
  button.removeAttribute('aria-disabled')
  button.removeAttribute('href')
  button.setAttribute('role', 'button')
  button.tabIndex = 0
  button.setAttribute('aria-controls', more.getAttribute('popovertarget'))
  button.onclick = () => more.click()
  button.onkeydown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      button.click()
    }
  }
}

function showDownloads() {
  // 只在 Windows 上按架构选：在 Mac（Apple 芯片也是 arm）上看官网、给别的电脑下载 Windows 版时要的是 x64
  const mine = onWindows ? (windowsArm && builds['windows-arm64'] ? 'windows-arm64' : 'windows-x64') : (macArch === 'x86' && builds['mac-intel'] ? 'mac-intel' : 'mac')
  for (const a of document.querySelectorAll('.dl-main')) {
    if (!onWindows && builds.mac && builds['mac-intel'] && !macArch) {
      a.querySelector('span').textContent = a.dataset.labelMac
      chooseMac(a)
      continue
    }
    const build = builds[mine]
    if (!build) continue
    enable(a, build.url)
    a.querySelector('span').textContent = onWindows ? a.dataset.labelWindows : a.dataset.labelMac
  }
  for (const a of document.querySelectorAll('.dl-menu [data-download]')) {
    const build = builds[a.dataset.download]
    if (!build) continue
    enable(a, build.url)
    a.querySelector('.dl-ver').textContent = `v${build.version}`
  }
}

function enable(a, url) {
  a.href = new URL(url, base).href
  a.removeAttribute('aria-disabled')
}

// 安装包两处都有：url 是国内下载源（阿里云 OSS，2026-12-16 起：国内直连官网只有十几 KB/s），fallback 是官网自己（海外快）。
// 中文页给国内的，英文页给官网的
const english = document.documentElement.lang.startsWith('en')
const pick = (entry) => (english ? entry?.fallback : null) ?? entry?.url

const latest = (name) => fetch(new URL(`${name}?t=${Date.now()}`, base), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)

latest('latest.json').then(async (info) => {
  const url = pick(info?.checksums?.arm64) ?? info?.downloads?.arm64
  if (!info?.version || !url) return
  const intel = pick(info.checksums?.x86_64) ?? info.downloads?.x86_64
  if (intel && !onWindows) {
    try {
      const hints = await navigator.userAgentData?.getHighEntropyValues(['architecture'])
      if (hints?.platform === 'macOS' && ['x86', 'arm'].includes(hints.architecture)) macArch = hints.architecture
    } catch {}
  }
  if (intel) builds['mac-intel'] = { url: intel, version: info.version }
  builds.mac = { url, version: info.version }
  showDownloads()
})

latest('latest-windows.json').then(async (info) => {
  const x64 = pick(info?.checksums?.x64)
  const arm = pick(info?.checksums?.arm64)
  if (!info?.version || !x64) return
  // Chrome、Edge 能读出电脑架构，ARM 电脑的左边按钮直接给 ARM64 包；读不出（Firefox 等）给 x64，ARM64 在下拉里
  if (onWindows) {
    try {
      windowsArm = (await navigator.userAgentData?.getHighEntropyValues(['architecture']))?.architecture === 'arm'
    } catch {}
  }
  builds['windows-x64'] = { url: x64, version: info.version }
  if (arm) builds['windows-arm64'] = { url: arm, version: info.version }
  showDownloads()
})

// 微信内置浏览器不能下载安装包：下载按钮下面提示到浏览器里打开
if (/MicroMessenger/i.test(navigator.userAgent)) for (const tip of document.querySelectorAll('.wechat-tip')) tip.hidden = false

// 截图仅在可见时切换。手动暂停后，滚回这一区域也保持暂停。
const watcher = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
  for (const entry of entries) entry.target.classList.toggle('in-view', entry.isIntersecting)
})
for (const button of document.querySelectorAll('.vtoggle')) {
  const box = button.closest('.stage, .panel')
  if (watcher) watcher.observe(box)
  else box.classList.add('in-view')
  let manuallyPaused = false
  const sync = paused => {
    box.classList.toggle('playing', !paused)
    button.toggleAttribute('data-paused', paused)
    button.setAttribute('aria-label', paused ? button.dataset.play : button.dataset.pause)
  }
  sync(reduceMotion.matches)
  reduceMotion.addEventListener?.('change', () => sync(reduceMotion.matches || manuallyPaused))
  button.addEventListener('click', () => {
    manuallyPaused = !button.hasAttribute('data-paused')
    sync(manuallyPaused)
  })
}

// 拷贝首次打开的命令（Invoker Commands；不支持的浏览器用点击兜底，只走一条）
// 微信等内置浏览器里 navigator.clipboard 可能用不了，退回选中文字再拷贝
function legacyCopy(text) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
  document.body.append(area)
  area.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch {}
  area.remove()
  return ok
}
async function copy(button, target) {
  const label = (button.dataset.label ??= button.textContent)
  const text = target.innerText.trim()
  let ok = true
  try { await navigator.clipboard.writeText(text) } catch { ok = legacyCopy(text) }
  button.textContent = ok ? button.dataset.copiedText : button.dataset.failedText
  button.toggleAttribute('data-copied', ok)
  setTimeout(() => { button.textContent = label; button.removeAttribute('data-copied') }, 2000)
}
if ('CommandEvent' in window) {
  document.addEventListener('command', (event) => {
    if (event.command === '--copy') copy(event.source, event.target)
  }, true)
} else {
  document.addEventListener('click', (event) => {
    const button = event.target.closest('button[command="--copy"]')
    const target = button && document.getElementById(button.getAttribute('commandfor'))
    if (target) copy(button, target)
  })
}
