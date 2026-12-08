import { useEffect, useRef, useState } from 'react'
import { TextLayer, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist'
import { HIGHLIGHT_COLORS, type Highlight } from '../db'

interface Props {
  doc: PDFDocumentProxy
  pageNumber: number
  scale: number
  /** Unscaled page size, used to reserve space before the page is drawn. */
  baseSize: { width: number; height: number }
  highlights: Highlight[]
  activeHighlight: string | null
  onHighlightClick: (id: string) => void
}

export function PdfPage({ doc, pageNumber, scale, baseSize, highlights, activeHighlight, onHighlightClick }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  const width = baseSize.width * scale
  const height = baseSize.height * scale

  // Only draw pages that are on (or near) the screen.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '800px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    let task: RenderTask | undefined
    let textLayer: TextLayer | undefined
    ;(async () => {
      const page = await doc.getPage(pageNumber)
      if (cancelled) return
      const viewport = page.getViewport({ scale })
      const canvas = canvasRef.current!
      const ratio = window.devicePixelRatio || 1
      canvas.width = Math.floor(viewport.width * ratio)
      canvas.height = Math.floor(viewport.height * ratio)
      const ctx = canvas.getContext('2d')!
      task = page.render({
        canvasContext: ctx,
        canvas,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      })
      try {
        await task.promise
      } catch {
        return // cancelled by a zoom change
      }
      if (cancelled) return
      const container = textRef.current!
      container.replaceChildren()
      textLayer = new TextLayer({ textContentSource: page.streamTextContent(), container, viewport })
      await textLayer.render().catch(() => {})
    })()
    return () => {
      cancelled = true
      task?.cancel()
      textLayer?.cancel()
    }
  }, [doc, pageNumber, scale, visible])

  return (
    <div
      ref={wrapRef}
      className="pdf-page"
      data-page={pageNumber}
      style={{ width, height, ['--total-scale-factor' as string]: scale }}
    >
      <canvas ref={canvasRef} style={{ width, height }} />
      <div className="hl-layer">
        {highlights.map((h) =>
          h.rects.map((r, i) => (
            <div
              key={h.id + i}
              className={h.id === activeHighlight ? 'hl active' : 'hl'}
              data-highlight={h.id}
              title={h.comment || undefined}
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.w * 100}%`,
                height: `${r.h * 100}%`,
                background: HIGHLIGHT_COLORS[h.color],
              }}
            />
          )),
        )}
      </div>
      <div ref={textRef} className="textLayer" />
      <div className="hl-hits">
        {highlights.map((h) =>
          h.rects.map((r, i) => (
            <button
              key={h.id + i}
              aria-label="Open highlight"
              className="hl-hit"
              onClick={() => onHighlightClick(h.id)}
              style={{ left: `${r.x * 100}%`, top: `${(r.y + r.h) * 100}%`, display: i === 0 ? undefined : 'none' }}
            >
              {h.comment ? '💬' : '•'}
            </button>
          )),
        )}
      </div>
      {!visible && <div className="page-placeholder">Page {pageNumber}</div>}
    </div>
  )
}
