import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GraphPayload, Kind } from '@fdi/schema'
import { buildIndex, nodeKey, splitKey } from '@fdi/schema/domain'
import { AboutData } from './about/AboutData.tsx'
import { PillLabel } from './PillLabel.tsx'
import { fetchGraph } from './api.ts'
import { saveForOffline } from './offline.ts'
import { ExploreTab } from './explore/ExploreTab.tsx'
import { checkMeds, mapKeysFor } from './meds/checkMeds.ts'
import { MyMedsTab } from './meds/MyMedsTab.tsx'
import { useMeds } from './meds/useMeds.ts'
import { droppedNotice } from './plural.ts'
import { useTheme } from './theme/useTheme.ts'
import { useUrlState } from './useUrlState.ts'
import './App.css'

const SITE_NAME = 'Food–Drug Interaction Map'
const TABS = ['explore', 'meds'] as const

export function App() {
  const [state, update] = useUrlState()
  const [graph, setGraph] = useState<GraphPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showingSaved, setShowingSaved] = useState(false)
  const [mapNote, setMapNote] = useState('')
  const focusMap = useRef(false)
  const focusMeds = useRef(false)
  // A Food asked from its Explore panel; never in the URL, cleared once FoodCheck has taken it.
  const [askedFood, setAskedFood] = useState<string | null>(null)
  const {
    meds,
    setMeds,
    brands,
    setBrands,
    notChecked,
    setNotChecked,
    dropped,
    shared,
    resolveShared,
  } = useMeds(graph)
  const ix = useMemo(() => (graph ? buildIndex(graph.nodes, graph.interactions) : null), [graph])
  // Derived, so it follows the Medication list while the filter is on.
  const medsFilter = useMemo(
    () => (state.meds && meds.length > 0 && ix ? mapKeysFor(ix, checkMeds(ix, meds), meds) : null),
    [state.meds, ix, meds],
  )

  // An empty list switches the filter off, however it got empty (Clear all, last remove, stale
  // link, Back), so a later addition never narrows the map. Undo does not switch it back on.
  useEffect(() => {
    if (graph && state.meds && meds.length === 0) update({ meds: false })
  }, [graph, state.meds, meds, update])

  const [aboutOpen, setAboutOpen] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [disclaimerOpen, setDisclaimerOpen] = useState(
    () => !window.matchMedia('(max-width: 768px)').matches,
  )

  useEffect(() => {
    let live = true
    fetchGraph().then(
      ({ graph: g, saved }) => {
        if (!live) return
        setGraph(g)
        setShowingSaved(saved)
        void saveForOffline(g)
      },
      (e: Error) => live && setError(e.message),
    )
    return () => {
      live = false
    }
  }, [attempt])

  // After "See on map", keyboard focus follows the person to the graph.
  useEffect(() => {
    if (!focusMap.current || state.tab !== 'explore' || !graph) return
    focusMap.current = false
    document.querySelector<HTMLElement>('.graph-host')?.focus()
  }, [state.tab, graph])

  // After an Explore pointer to My meds, keyboard focus follows to the Add box.
  useEffect(() => {
    if (!focusMeds.current || state.tab !== 'meds' || !graph) return
    focusMeds.current = false
    document.getElementById('med-input')?.focus()
  }, [state.tab, graph])

  // A Share link opens on My meds, where the prompt lives.
  useEffect(() => {
    if (shared && state.tab !== 'meds') update({ tab: 'meds' })
  }, [shared, state.tab, update])

  const openMeds = () => {
    focusMeds.current = true
    update({ tab: 'meds' }, { push: true })
  }

  // Back/Forward restore the Food with the history entry (state, never the URL).
  useEffect(() => {
    const onPop = () => setAskedFood(history.state?.askedFood ?? null)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const clearAsked = useCallback(() => setAskedFood(null), [])
  const askFood = (id: string) => {
    setAskedFood(id)
    update({ tab: 'meds' }, { push: true, state: { askedFood: id } })
  }

  // One node's panel on the whole map; the panel takes focus itself when it opens.
  const openNode = (node: string) =>
    update({ tab: 'explore', node, q: '', meds: false }, { push: true })

  const retry = () => {
    setError(null)
    setAttempt((n) => n + 1)
  }

  const selectedKind: Kind | null =
    state.tab === 'explore' && state.node ? splitKey(state.node)[0] : null
  // The tab, history and screen-reader title names the view. Derived from the URL state and the
  // Dataset only: on My meds never a node, so no Medication, Brand name or asked Food leaks.
  const viewName =
    state.tab === 'meds'
      ? 'My meds'
      : state.node && graph
        ? graph.nodes.find((n) => nodeKey(n.kind, n.id) === state.node)?.name
        : undefined
  useEffect(() => {
    document.title = viewName ? `${viewName} – ${SITE_NAME}` : SITE_NAME
  }, [viewName])

  const palette = useTheme(state.tint, selectedKind)

  return (
    <div className="app">
      <header className="app__bar">
        <h1 className="app__title mono-label">Food–Drug Interaction Map</h1>
        <div className="app__tabs" role="tablist" aria-label="View">
          {TABS.map((tab, i) => (
            <button
              key={tab}
              id={`tab-${tab}`}
              role="tab"
              className="pill-button"
              aria-selected={state.tab === tab}
              aria-controls="view-panel"
              tabIndex={state.tab === tab ? 0 : -1}
              onClick={() => update({ tab }, { push: true })}
              onKeyDown={(e) => {
                const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[
                  e.key
                ]
                if (to === undefined) return
                e.preventDefault()
                const next = TABS[(to + TABS.length) % TABS.length]!
                update({ tab: next }, { push: true })
                document.getElementById(`tab-${next}`)?.focus()
              }}
            >
              <PillLabel>{tab === 'explore' ? 'Explore' : 'My meds'}</PillLabel>
            </button>
          ))}
        </div>
        <button
          className="app__palette"
          aria-pressed={state.tint}
          onClick={() => update({ tint: !state.tint })}
        >
          <PillLabel>Color</PillLabel>
        </button>
      </header>

      {error && (
        <div role="alert" className="app__banner">
          Couldn't load the interaction data.{' '}
          <button className="pill-button" onClick={retry}>
            <PillLabel>Retry</PillLabel>
          </button>
        </div>
      )}

      <p role="status" className="app__saved mono-label">
        {showingSaved && 'Showing saved data'}
      </p>

      {dropped > 0 && (
        <p role="status" className="meds__notice">
          {droppedNotice(dropped)}
        </p>
      )}

      <main className="app__main">
        <div
          id="view-panel"
          role="tabpanel"
          className="app__panel"
          aria-labelledby={`tab-${state.tab}`}
        >
          {!graph ? (
            !error && <p className="app__loading mono-label">Loading…</p>
          ) : state.tab === 'explore' ? (
            <ExploreTab
              graph={graph}
              state={state}
              update={update}
              palette={palette}
              medsFilter={medsFilter}
              clearMedsFilter={() => update({ meds: false })}
              meds={meds}
              addMed={(id) => setMeds((m) => (m.includes(id) ? m : [...m, id]))}
              openMeds={openMeds}
              askFood={askFood}
            />
          ) : (
            <MyMedsTab
              graph={graph}
              shared={shared}
              resolveShared={resolveShared}
              meds={meds}
              setMeds={setMeds}
              brands={brands}
              setBrands={setBrands}
              notChecked={notChecked}
              setNotChecked={setNotChecked}
              askedFood={askedFood}
              onAskedFood={clearAsked}
              onOpenDrug={(id) => openNode(nodeKey('drug', id))}
              onOpenFood={(id) => openNode(nodeKey('food', id))}
              onSeeOnMap={() => {
                focusMap.current = true
                setMapNote(
                  `Showing your ${meds.length} ${meds.length === 1 ? 'medicine' : 'medicines'}`,
                )
                update(
                  { tab: 'explore', node: null, q: '', mech: true, meds: true },
                  { push: true },
                )
              }}
            />
          )}
        </div>
      </main>

      <p className="sr-only" role="status">
        {state.meds ? mapNote : ''}
      </p>

      <footer className="app__footer">
        {/* Phones: one line always on screen, the rest one tap away. Wide screens: open. */}
        <details open={disclaimerOpen} onToggle={(e) => setDisclaimerOpen(e.currentTarget.open)}>
          <summary>
            <span className="app__footer-lead">Not medical advice.</span>{' '}
            <span className="app__footer-more">Read more</span>
          </summary>
          <p className="app__footer-full">
            Informational only — not medical advice. Talk to your pharmacist or doctor before
            changing your diet or medications.
          </p>
        </details>
        <button className="app__about" disabled={!graph} onClick={() => setAboutOpen(true)}>
          About the data
        </button>
      </footer>
      {aboutOpen && graph && (
        <AboutData
          graph={graph}
          onClose={() => setAboutOpen(false)}
          onSelectNode={(node) => {
            setAboutOpen(false)
            openNode(node)
          }}
        />
      )}
    </div>
  )
}
