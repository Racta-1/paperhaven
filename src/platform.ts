// Small layer over the differences between the web app and the desktop app.
import { fetch as tauriFetch } from '@tauri-apps/plugin-http'
import { openUrl } from '@tauri-apps/plugin-opener'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'

/** True inside the desktop app. */
export const isDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

/**
 * Network requests. The desktop app sends them from the app itself, so sites that
 * block requests from web pages (most publishers, Semantic Scholar) still work.
 */
export function netFetch(url: string, init?: RequestInit): Promise<Response> {
  return isDesktop ? tauriFetch(url, init) : globalThis.fetch(url, init)
}

/** Open a link in the user's normal web browser. */
export function openExternal(url: string) {
  if (isDesktop) openUrl(url).catch(() => {})
  else window.open(url, '_blank', 'noopener')
}

/** In the desktop app, send every link that would open a new tab to the user's browser instead. */
export function routeExternalLinks() {
  if (!isDesktop) return
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!a || !/^https?:/.test(a.href)) return
    e.preventDefault()
    openExternal(a.href)
  })
}

/**
 * Save a file to the user's computer. The web app downloads it; the desktop app asks where to save.
 * Returns false if the user cancelled.
 */
export async function saveFile(name: string, blob: Blob): Promise<boolean> {
  if (isDesktop) {
    const ext = name.split('.').pop() ?? ''
    const path = await save({ defaultPath: name, filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] })
    if (!path) return false
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()))
    return true
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}
