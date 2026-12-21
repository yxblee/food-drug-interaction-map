import { useCallback, useEffect, useMemo, useState } from 'react'
import type { GraphPayload } from '@fdi/schema'
import { buildIndex, nodeKey, searchNodes, splitKey } from '@fdi/schema/domain'
import { PillLabel } from '../PillLabel.tsx'
import { chooseView } from '../graph/chooseView.ts'
import { GraphView } from '../graph/GraphView.tsx'
import { useEnv } from '../graph/useEnv.ts'
import { srRows } from '../graph/srRows.ts'
import { computeFocus, filterRenderGraph, toRenderGraph } from '../graph/renderGraph.ts'
import type { Palette } from '../theme/tokens.ts'
import type { ViewState } from '../urlState.ts'
import { browseKeys, stepKey } from './browse.ts'
import { checkFood } from '../meds/checkMeds.ts'
import { yourMedsByRow } from './yourMeds.ts'
import { Legend } from './Legend.tsx'
import { SidePanel } from './SidePanel.tsx'
import { Search } from './Search.tsx'
import { SeverityFilter } from './SeverityFilter.tsx'
import './explore.css'

const STARTER = nodeKey('food', 'grapefruit')

export interface ExploreTabProps {
  graph: GraphPayload
  state: ViewState
  update: (patch: Partial<ViewState>, opts?: { push?: boolean }) => void
  palette: Palette
  medsFilter: Set<string> | null
  clearMedsFilter: () => void
  meds: string[]
  addMed: (id: string) => void
  openMeds: () => void
  askFood: (id: string) => void
}

export function ExploreTab({
  graph,
  state,
  update,
  palette,
  medsFilter,
  clearMedsFilter,
  meds,
  addMed,
  openMeds,
  askFood,
}: ExploreTabProps) {
  // Search, browsing and highlighting all work within what the graph currently shows.
  const nodes = useMemo(
    () =>
      medsFilter ? graph.nodes.filter((n) => medsFilter.has(nodeKey(n.kind, n.id))) : graph.nodes,
    [graph, medsFilter],
  )
  const keys = useMemo(() => browseKeys(nodes, state.q), [nodes, state.q])
  const known = useMemo(() => new Set(graph.nodes.map((n) => nodeKey(n.kind, n.id))), [graph])
  const node = state.node
  const selected = node && known.has(node) ? node : null

  // A link to an item that is no longer in the dataset: say so, then clear it from the URL.
  const [staleNode, setStaleNode] = useState<string | null>(null)
  if (node && !selected && staleNode !== node) setStaleNode(node)
  else if (selected && staleNode) setStaleNode(null)
  const stale = staleNode !== null && !selected
  useEffect(() => {
    if (node && !selected) update({ node: null })
  }, [node, selected, update])
  // A link to one Interaction: without a panel, open its Drug's; an id nobody knows is said so, then dropped.
  const linked = state.interaction
  const linkedRow = linked ? graph.interactions.find((i) => i.id === linked) : undefined
  const [missingIx, setMissingIx] = useState<{ node: string | null } | null>(null)
  if (linked && !linkedRow && !missingIx) setMissingIx({ node })
  useEffect(() => {
    if (!linked) return
    if (!linkedRow) update({ interaction: null })
    else if (!selected) update({ node: nodeKey('drug', linkedRow.drug), interaction: linked })
  }, [linked, linkedRow, selected, update])
  const onNotFound = useCallback(() => {
    setStaleNode(node)
    update({ node: null })
  }, [node, update])

  const select = useCallback((key: string) => update({ node: key }, { push: true }), [update])
  const step = useCallback(
    (dir: 1 | -1) => {
      const to = node && stepKey(keys, node, dir)
      if (to) update({ node: to })
    },
    [node, keys, update],
  )
  const prev = useCallback(() => step(-1), [step])
  const next = useCallback(() => step(1), [step])
  const close = useCallback(() => update({ node: null }), [update])

  const opts = { mechanisms: state.mech, severities: state.sev }
  const base = useMemo(
    () => toRenderGraph(graph, opts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph, state.mech, state.sev],
  )
  // A selected node the filter hides stays; only then does a selection rebuild the graph.
  const kept = selected && !base.nodes.some((n) => n.key === selected) ? selected : null
  const renderGraph = useMemo(() => {
    const full = kept ? toRenderGraph(graph, { ...opts, selected: kept }) : base
    return medsFilter ? filterRenderGraph(full, medsFilter) : full
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, base, kept, medsFilter])
  const ix = useMemo(() => buildIndex(graph.nodes, graph.interactions), [graph])
  // The same on-device check "Can I have…?" answers with; nothing about the list leaves it.
  const yourMeds = useMemo(() => {
    if (!selected || !meds.length) return undefined
    const [kind, id] = splitKey(selected)
    return kind === 'food' ? yourMedsByRow(checkFood(ix, id, meds)) : undefined
  }, [ix, selected, meds])
  const matches = useMemo(
    () =>
      state.q.trim()
        ? new Set(searchNodes(nodes, state.q, Infinity).map((r) => nodeKey(r.kind, r.id)))
        : null,
    [nodes, state.q],
  )
  const focus = useMemo(
    () => ({ selected, focus: computeFocus(ix, selected, matches) ?? medsFilter }),
    [ix, selected, matches, medsFilter],
  )
  const env = useEnv()
  const { view, canToggle } = chooseView(env, state.view)
  const srList = useMemo(() => srRows(ix, selected, state.sev), [ix, selected, state.sev])
  const onGraphSelect = useCallback(
    (key: string | null) => (key ? select(key) : update({ node: null }, { push: true })),
    [select, update],
  )

  return (
    <div className="explore">
      <div className="explore__bar">
        <Search nodes={nodes} interactions={graph.interactions} state={state} update={update} />
        {medsFilter && (
          <button className="pill-button" onClick={clearMedsFilter}>
            <PillLabel>Showing your meds ✕</PillLabel>
          </button>
        )}
        {canToggle &&
          (['2d', '3d'] as const).map((v) => (
            <button
              key={v}
              className="pill-button"
              aria-pressed={view === v}
              onClick={() => update({ view: v })}
            >
              <PillLabel>{v === '2d' ? '2D' : '3D'}</PillLabel>
            </button>
          ))}
        <button
          className="pill-button"
          aria-pressed={state.mech}
          onClick={() => update({ mech: !state.mech })}
        >
          <PillLabel>Mechanisms</PillLabel>
        </button>
        <SeverityFilter shown={state.sev} onChange={(sev) => update({ sev })} />
        {!selected && !state.q && !medsFilter && known.has(STARTER) && (
          <p className="explore__hint">
            New here?{' '}
            <button className="link-button" onClick={() => select(STARTER)}>
              Try grapefruit
            </button>
            {/* Only while the list is empty: otherwise the person already knows My meds. */}
            {meds.length === 0 && (
              <>
                {' · Taking medicines? '}
                <button className="link-button" onClick={openMeds}>
                  Check them in My meds
                </button>
              </>
            )}
          </p>
        )}
      </div>
      {/* Remounting closes it when the panel opens; the person can reopen it. */}
      <Legend key={selected ? 'panel' : 'free'} />
      {/* After the controls in DOM order so keyboard users reach search first. */}
      <GraphView
        graph={renderGraph}
        view={view}
        motion={!env.reducedMotion}
        focus={focus}
        panelOpen={!!selected}
        palette={palette}
        onSelect={onGraphSelect}
      />
      {view === '3d' && selected && (
        <div className="sr-only" aria-live="polite">
          <p>Interactions for the selected item:</p>
          <ul>
            {srList.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {stale && (
        <p className="notice" role="status">
          That item is no longer in the dataset.
        </p>
      )}
      {missingIx && missingIx.node === node && (
        <p className="notice" role="status">
          That interaction isn't in the dataset.
        </p>
      )}
      {selected && (
        <SidePanel
          interactionId={linkedRow?.id ?? null}
          nodeKey={selected}
          onSelect={select}
          onPrev={prev}
          onNext={next}
          onClose={close}
          onNotFound={onNotFound}
          meds={meds}
          yourMeds={yourMeds}
          onAddMed={addMed}
          onOpenMeds={openMeds}
          onAskFood={askFood}
        />
      )}
    </div>
  )
}
