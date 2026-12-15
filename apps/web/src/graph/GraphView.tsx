import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Palette } from '../theme/tokens.ts'
import { nearestInDirection, stepInOrder, type NavDir, type NavPoint } from './nav.ts'
import { load3d, type LoadState } from './load3d.ts'
import { create2d } from './render2d.ts'
import { NO_INSET, type Inset, type RenderGraph } from './renderGraph.ts'
import type { Focus, GraphRenderer } from './types.ts'
import './graph.css'

interface Props {
  graph: RenderGraph
  view: '3d' | '2d'
  motion: boolean
  focus: Focus
  panelOpen: boolean
  palette: Palette
  onSelect: (key: string | null) => void
}

// The controls bar overlays the top of the map (tall on phones, where its pills wrap), and the side
// panel overlays the bottom (full-width on phones) or the right: a node framed under either has
// its focus ring hidden (WCAG 2.4.11).
function insetOf(host: HTMLElement): Inset {
  const h = host.getBoundingClientRect()
  const bar = host.parentElement?.querySelector('.explore__bar')
  const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom - h.top) : 0
  const panel = host.parentElement?.querySelector('.panel')
  if (!panel) return { ...NO_INSET, top }
  const p = panel.getBoundingClientRect()
  return p.width >= h.width * 0.9
    ? { right: 0, bottom: Math.max(0, h.bottom - p.top), top }
    : { right: Math.max(0, h.right - p.left), bottom: 0, top }
}

// Zoom controls sit in the corner of the space the panel leaves.
function placeControls(el: HTMLElement | null, inset: Inset) {
  el?.style.setProperty('--inset-right', `${inset.right}px`)
  el?.style.setProperty('--inset-bottom', `${inset.bottom}px`)
}

const ICON = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  'aria-hidden': true,
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
} as const

export function GraphView(props: Props) {
  const host = useRef<HTMLDivElement>(null)
  const renderer = useRef<GraphRenderer | null>(null)
  const applied = useRef<RenderGraph | null>(null)
  const latest = useRef(props)
  const inset = useRef<Inset>(NO_INSET)
  const controls = useRef<HTMLDivElement>(null)
  useEffect(() => {
    latest.current = props
  })

  // 3D that failed to load falls back to 2D for this visit; the URL's view is left alone.
  const [load, setLoad] = useState<LoadState>('ready')
  const [attempt, setAttempt] = useState(0)
  const [seenView, setSeenView] = useState(props.view)
  if (seenView !== props.view) {
    setSeenView(props.view)
    setLoad('ready')
  }
  const view = props.view === '3d' && load !== 'failed' ? '3d' : '2d'

  useEffect(() => {
    let cancelled = false
    const el = host.current!
    const start = (r: GraphRenderer) => {
      const { graph, focus, palette } = latest.current
      r.mount(el)
      r.onSelect((key) => latest.current.onSelect(key))
      r.setTheme(palette)
      r.setInset(inset.current)
      r.setData(graph)
      r.setFocus(focus)
      applied.current = graph
      renderer.current = r
    }
    // The 3D renderer (three.js) is its own chunk, fetched only when 3D is shown.
    if (view === '3d') {
      void load3d(
        () => import('./render3d.ts'),
        { motion: props.motion },
        (s) => !cancelled && setLoad(s),
      ).then((r) => {
        if (r && !cancelled) start(r)
        else r?.destroy()
      })
    } else {
      start(create2d({ motion: props.motion }))
    }
    return () => {
      cancelled = true
      renderer.current?.destroy()
      renderer.current = null
    }
  }, [view, props.motion, attempt])

  useEffect(() => {
    if (!renderer.current || applied.current === props.graph) return
    renderer.current.setData(props.graph)
    renderer.current.setFocus(latest.current.focus)
    applied.current = props.graph
  }, [props.graph])

  // Frame the selection in the space the bar and panel leave, and again as either resizes. With no
  // panel nothing is framed but the whole graph, which keeps the full view.
  useEffect(() => {
    const el = host.current!
    const panel = props.panelOpen ? el.parentElement?.querySelector('.panel') : null
    const bar = el.parentElement?.querySelector('.explore__bar')
    if (!panel) return
    const zoomEl = controls.current
    const ro = new ResizeObserver(() => {
      inset.current = insetOf(el)
      renderer.current?.setInset(inset.current)
      renderer.current?.fit()
      placeControls(zoomEl, inset.current)
    })
    ro.observe(panel)
    if (bar) ro.observe(bar)
    return () => {
      ro.disconnect()
      inset.current = NO_INSET
      renderer.current?.setInset(NO_INSET)
      placeControls(zoomEl, NO_INSET)
    }
  }, [props.panelOpen])

  useEffect(() => renderer.current?.setFocus(props.focus), [props.focus])
  useEffect(() => renderer.current?.setTheme(props.palette), [props.palette])

  // One tab stop; arrows move an active node inside it (roving, via aria-activedescendant in 2D).
  const [announce, setAnnounce] = useState('')
  const active = useRef<string | null>(null)
  const activate = (p: NavPoint | null) => {
    if (!p) return
    active.current = p.key
    renderer.current?.setActive(p.key)
    host.current?.setAttribute('data-active', '')
    // 2D exposes the node through aria-activedescendant; 3D has no DOM nodes to point at.
    if (view === '3d') setAnnounce(p.label)
  }
  const onFocus = (e: React.FocusEvent) => {
    if (e.target !== e.currentTarget) return
    const pts = renderer.current?.points() ?? []
    const start =
      pts.find((p) => p.key === active.current) ??
      pts.find((p) => p.key === props.focus.selected) ??
      pts[0]
    activate(start ?? null)
  }
  const onBlur = () => {
    renderer.current?.setActive(null)
    host.current?.removeAttribute('data-active')
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const r = renderer.current
    if (!r || e.altKey || e.ctrlKey || e.metaKey) return
    const pts = r.points()
    const here = pts.find((p) => p.key === active.current) ?? null
    const dir: NavDir | undefined = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'up',
      ArrowDown: 'down',
    }[e.key] as NavDir | undefined
    if (dir) {
      const next = here
        ? (nearestInDirection(here, pts, dir) ??
          stepInOrder(pts, here.key, dir === 'left' || dir === 'up' ? -1 : 1))
        : stepInOrder(pts, null, 1)
      activate(next)
    } else if (e.key === 'Home') activate(pts[0] ?? null)
    else if (e.key === 'End') activate(pts[pts.length - 1] ?? null)
    else if ((e.key === 'Enter' || e.key === ' ') && here) props.onSelect(here.key)
    else if (e.key === 'Escape') host.current?.blur()
    else return
    e.preventDefault()
  }

  return (
    <>
      <div
        ref={host}
        className="graph-host"
        tabIndex={0}
        role="application"
        aria-label="Map of foods, drugs and mechanisms"
        aria-describedby="graph-help"
        onFocus={onFocus}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
      {view === '2d' && (
        <div ref={controls} className="graph-zoom" role="group" aria-label="Map zoom">
          <button type="button" aria-label="Zoom in" onClick={() => renderer.current?.zoomBy?.(2)}>
            <svg {...ICON}>
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => renderer.current?.zoomBy?.(0.5)}
          >
            <svg {...ICON}>
              <path d="M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Reset map view"
            onClick={() => renderer.current?.reset?.()}
          >
            <svg {...ICON}>
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        </div>
      )}
      <div className="graph-status" role="status">
        {load === 'loading' && view === '3d' && (
          <p className="graph-status__loading">Loading 3D map…</p>
        )}
        {load === 'failed' && (
          <div className="graph-status__notice">
            <p>The 3D map could not load, so this is the 2D map.</p>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setLoad('loading')
                setAttempt((n) => n + 1)
              }}
            >
              Try 3D again
            </button>
          </div>
        )}
      </div>
      <p id="graph-help" className="sr-only">
        Use the arrow keys to move between items, Enter to open one, Escape to leave the map.
      </p>
      <div className="sr-only" role="status">
        {announce}
      </div>
    </>
  )
}
