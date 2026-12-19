import { useEffect, useMemo, useRef, useState } from 'react'
import type { GraphPayload } from '@fdi/schema'
import { groupTerm, nodeKey, searchNodes, type Index } from '@fdi/schema/domain'
import { PAIRING_MEANING, PairingRow } from '../explore/PairingRow.tsx'
import { SEVERITY_LABEL } from '../explore/SeverityBadge.tsx'
import { checkFood, pairingsForFood, type DrugPairings } from './checkMeds.ts'
import { Combobox, NoMatch } from './Combobox.tsx'
import { ExploreFoodLink } from './ExploreFoodLink.tsx'
import { WarningRow } from './WarningRow.tsx'
import { foodCheckToText } from './foodWarningsToText.ts'
import { PillLabel } from '../PillLabel.tsx'

/** "Can I have…?": one Food answered against the Medication list, on device. */
export function FoodCheck({
  graph,
  ix,
  meds,
  notChecked,
  helps,
  onOpenFood,
  askedFood,
  onAskedFood,
}: {
  graph: GraphPayload
  ix: Index
  meds: string[]
  notChecked: string[]
  helps: DrugPairings[]
  onOpenFood: (id: string) => void
  /** A Food picked on its Explore panel: answered at once, answer focused. */
  askedFood?: string | null
  onAskedFood?: () => void
}) {
  const [query, setQuery] = useState('')
  const [copyNotice, setCopyNotice] = useState('')
  // The Food being answered, with the name the person typed (an Alias such as "wine").
  const [picked, setPicked] = useState<{ id: string; matched: string } | null>(null)
  const foods = useMemo(() => graph.nodes.filter((n) => n.kind === 'food'), [graph])
  const options = useMemo(() => searchNodes(foods, query, 8), [foods, query])
  const food = picked && ix.nodes.get(nodeKey('food', picked.id))
  const warnings = useMemo(() => (picked ? checkFood(ix, picked.id, meds) : []), [ix, picked, meds])
  // Helpful pairings never carry a Severity (ADR 0005): they sit beside the answer, not in it.
  const helpful = food ? pairingsForFood(helps, food) : []
  const helpedNames = helpful.map((h) => h.drug.name).join(', ')
  const drugs = [...new Set(warnings.flatMap((w) => w.affected.map((h) => h.drug.name)))]
  const mixed = warnings.some((w) =>
    w.affected.some((h) => h.interaction.severity !== warnings[0].severity),
  )

  const answer = useRef<HTMLParagraphElement>(null)
  // A Food asked from Explore is picked during render (no flash of the old answer), then focused.
  const asked = askedFood ? ix.nodes.get(nodeKey('food', askedFood)) : undefined
  if (asked && picked?.id !== asked.id) setPicked({ id: asked.id, matched: asked.name })
  useEffect(() => {
    if (!askedFood) return
    // An id the graph does not know picks nothing: leave focus where it is.
    if (asked) answer.current?.focus()
    onAskedFood?.()
  }, [askedFood, asked, onAskedFood])

  // A "Copied" notice belongs to the answer it was made for.
  useEffect(() => setCopyNotice(''), [picked, meds, notChecked])

  const copy = () => {
    const date = new Date().toLocaleDateString(undefined, { dateStyle: 'long' })
    const name = (id: string) => ix.nodes.get(nodeKey('drug', id))?.name ?? id
    const text = foodCheckToText(food!.name, warnings, date, {
      covered: meds.length ? meds.map(name).join(', ') : undefined,
      notChecked,
      helps: helpful,
      inheritedName: name,
    })
    navigator.clipboard.writeText(text).then(
      () => setCopyNotice('Copied to clipboard'),
      () => setCopyNotice("Couldn't copy. Try Print instead"),
    )
  }

  return (
    <section className="foodcheck" aria-label="Check a food">
      <Combobox
        id="food"
        label="Can I have…?"
        placeholder="e.g. grapefruit or wine"
        listLabel="Matching foods"
        query={query}
        onQuery={setQuery}
        rows={options.map((o) => ({
          key: o.id,
          label: (
            <>
              {o.name}
              {o.matched !== o.name && (
                <span className="mono-label mono-label--case"> ({o.matched})</span>
              )}
              {o.group && <span className="mono-label"> · {groupTerm('food')}</span>}
            </>
          ),
          pick: () => {
            setPicked({ id: o.id, matched: o.matched })
            setCopyNotice('')
            setQuery('')
          },
        }))}
      >
        {options.length === 0 && !!query.trim() && <NoMatch hint="Check the spelling." />}
      </Combobox>
      <p ref={answer} tabIndex={-1} role="status" className="meds__status">
        {food && (
          <>
            {meds.length === 0 ? (
              notChecked.length > 0 ? (
                <>
                  We can't check <FoodName food={food} matched={picked.matched} />: none of the
                  names on your list are in our dataset.
                </>
              ) : (
                <>
                  Add your medications first, then we can check{' '}
                  <FoodName food={food} matched={picked.matched} /> against them.{' '}
                  <ExploreFoodLink id={food.id} onOpenFood={onOpenFood}>
                    See what {food.name} affects in Explore
                  </ExploreFoodLink>
                </>
              )
            ) : warnings.length === 0 ? (
              <>
                Our dataset has no interaction between{' '}
                <FoodName food={food} matched={picked.matched} /> and the {meds.length}{' '}
                {meds.length === 1 ? 'medication' : 'medications'} on your list. That doesn't mean
                the combination is safe: our dataset is not exhaustive. Ask your pharmacist if
                you're unsure.
                {helpful.length > 0 && (
                  <>
                    {' '}
                    <FoodName food={food} matched={picked.matched} /> is a Helpful pairing for{' '}
                    {helpedNames}: see Helps to take with below.
                  </>
                )}
              </>
            ) : (
              <>
                <FoodName food={food} matched={picked.matched} /> interacts with {drugs.join(', ')}{' '}
                on your list. Severity: {mixed && 'up to '}
                {SEVERITY_LABEL[warnings[0].severity]}.
                {helpful.length > 0 && (
                  <>
                    {' '}
                    <FoodName food={food} matched={picked.matched} /> is also a Helpful pairing for{' '}
                    {helpedNames}: see Helps to take with below.
                  </>
                )}
              </>
            )}
            {meds.length > 0 && notChecked.length > 0 && (
              <> Not checked: {notChecked.join(', ')}.</>
            )}
          </>
        )}
      </p>
      {warnings.length > 0 && (
        <ul className="meds__list">
          {warnings.map((w) => (
            <WarningRow
              key={w.food.id}
              warning={w}
              helps={helps}
              showSeverity
              onOpenFood={onOpenFood}
            />
          ))}
        </ul>
      )}
      {food && navigator.clipboard && (
        <div className="foodcheck__actions">
          <button
            className="pill-button"
            aria-label={`Copy answer for ${food.name}`}
            onClick={copy}
          >
            <PillLabel>Copy</PillLabel>
          </button>
          {/* aria-live, not role="status": the answer above is the one status in this section. */}
          <p aria-live="polite" className="meds__status foodcheck__notice">
            {copyNotice}
          </p>
        </div>
      )}
      {food && helpful.length > 0 && (
        <section className="foodcheck__helps" aria-labelledby="foodcheck-helps-title">
          <h4 id="foodcheck-helps-title">Helps to take with</h4>
          <p className="pairing-meaning">{PAIRING_MEANING}</p>
          <ul className="panel__rows">
            {helpful.flatMap(({ drug, pairings }) =>
              pairings.map(({ pairing, inheritedFrom }) => (
                <PairingRow
                  key={pairing.id}
                  pairing={pairing}
                  nodes={{ [nodeKey('drug', drug.id)]: drug }}
                  perspective="food"
                  inheritedFrom={inheritedFrom}
                />
              )),
            )}
          </ul>
        </section>
      )}
    </section>
  )
}

function FoodName({ food, matched }: { food: { name: string }; matched: string }) {
  return (
    <strong>
      {food.name}
      {matched !== food.name && ` (${matched})`}
    </strong>
  )
}
