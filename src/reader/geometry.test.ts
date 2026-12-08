import { describe, expect, it } from 'vitest'
import { toPageRects } from './geometry'

const page = { left: 100, top: 50, width: 600, height: 800 }

describe('toPageRects', () => {
  it('normalizes to page fractions', () => {
    const [r] = toPageRects([{ left: 160, top: 130, width: 300, height: 16 }], page)
    expect(r.x).toBeCloseTo(0.1)
    expect(r.y).toBeCloseTo(0.1)
    expect(r.w).toBeCloseTo(0.5)
    expect(r.h).toBeCloseTo(0.02)
  })

  it('joins pieces on the same line and keeps separate lines apart', () => {
    const rects = toPageRects(
      [
        { left: 160, top: 130, width: 100, height: 16 },
        { left: 262, top: 131, width: 100, height: 15 },
        { left: 180, top: 130, width: 20, height: 16 }, // nested span
        { left: 160, top: 150, width: 200, height: 16 },
        { left: 160, top: 170, width: 0, height: 16 }, // empty
      ],
      page,
    )
    expect(rects).toHaveLength(2)
    expect(rects[0].x).toBeCloseTo(0.1)
    expect(rects[0].w).toBeCloseTo(202 / 600)
    expect(rects[1].y).toBeCloseTo(100 / 800)
  })

  it('clips boxes that spill off the page', () => {
    const [r] = toPageRects([{ left: 650, top: 40, width: 100, height: 20 }], page)
    expect(r.x + r.w).toBeCloseTo(1)
    expect(r.y).toBe(0)
  })
})
