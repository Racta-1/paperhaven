import type { Rect } from '../db'

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Turn the screen rectangles of a text selection into page-relative fractions (0–1),
 * dropping empty or off-page boxes and joining pieces that sit on the same line.
 */
export function toPageRects(client: Box[], page: Box): Rect[] {
  const rects = client
    .filter((r) => r.width > 0.5 && r.height > 0.5)
    .map((r) => ({
      x: (r.left - page.left) / page.width,
      y: (r.top - page.top) / page.height,
      w: r.width / page.width,
      h: r.height / page.height,
    }))
    .filter((r) => r.x < 1 && r.y < 1 && r.x + r.w > 0 && r.y + r.h > 0)
    .sort((a, b) => a.y - b.y || a.x - b.x)

  const merged: Rect[] = []
  for (const r of rects) {
    const last = merged[merged.length - 1]
    const sameLine = last && Math.abs(last.y - r.y) < last.h * 0.5 && Math.abs(last.h - r.h) < last.h * 0.6
    // Skip boxes that sit inside one we already have (browsers report nested spans).
    if (last && r.x >= last.x - 1e-4 && r.x + r.w <= last.x + last.w + 1e-4 && r.y >= last.y - 1e-4 && r.y + r.h <= last.y + last.h + 1e-4) continue
    if (sameLine && r.x <= last.x + last.w + 0.01) {
      const right = Math.max(last.x + last.w, r.x + r.w)
      const top = Math.min(last.y, r.y)
      const bottom = Math.max(last.y + last.h, r.y + r.h)
      last.x = Math.min(last.x, r.x)
      last.w = right - last.x
      last.y = top
      last.h = bottom - top
    } else merged.push({ ...r })
  }
  return merged.map((r) => {
    const x = Math.max(0, r.x)
    const y = Math.max(0, r.y)
    return { x, y, w: Math.min(1, r.x + r.w) - x, h: Math.min(1, r.y + r.h) - y }
  })
}
