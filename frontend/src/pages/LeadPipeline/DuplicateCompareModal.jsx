import React, { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'

function discoveredDate(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10)
}

const fields = [
  ['Title', (lead) => lead.title],
  ['Company', (lead) => lead.organization_name || lead.company_name],
  ['Source', (lead) => lead.source_name],
  ['Discovered date (UTC)', (lead) => discoveredDate(lead.discovered_at)],
]

// lead-001 is the existing Acme fixture used by the pipeline's offline fallback.
const demoCandidates = [{
  id: 'fe43-demo-acme', company_name: 'Acme Cloud Robotics', title: 'Junior Python Developer',
  source_name: 'Company careers', discovered_at: '2026-10-15', review_required: true,
}]

function reviewKey(leadId, candidateId) {
  return 'crm:fe43:mock:' + JSON.stringify([leadId, candidateId])
}

function readMockDecision(leadId, candidateId) {
  try {
    return window.localStorage.getItem(reviewKey(leadId, candidateId))
  } catch {
    return null
  }
}

// A future API adapter can supply saveDecision(leadId, candidateId, 'keep' | 'dismiss').
// Its promise must resolve only after the server accepts the decision.
export function DuplicateReview({ lead, saveDecision }) {
  const [decisions, setDecisions] = useState({})
  const [seen, setSeen] = useState([])
  const [selected, setSelected] = useState(null)
  const supplied = lead.potential_duplicates
  const candidates = Array.isArray(supplied) ? supplied : (
    supplied == null && lead.id === 'lead-001' && !saveDecision ? demoCandidates : []
  )

  function decisionFor(id) {
    return decisions[id] ?? (saveDecision ? null : readMockDecision(lead.id, id))
  }

  const flagged = candidates.filter(item => item?.id && item.id !== lead.id &&
    item.review_required === true && decisionFor(item.id) !== 'dismiss')
  const active = flagged.find(item => item.id === selected) ??
    flagged.find(item => !seen.includes(item.id) && decisionFor(item.id) !== 'keep')

  function close(id) {
    setSeen(previous => previous.includes(id) ? previous : [...previous, id])
    setSelected(null)
  }

  async function save(leadId, candidateId, decision) {
    if (saveDecision) await saveDecision(leadId, candidateId, decision)
    else window.localStorage.setItem(reviewKey(leadId, candidateId), decision)
    setDecisions(previous => ({ ...previous, [candidateId]: decision }))
    close(candidateId)
  }

  if (!lead.id || !flagged.length) return null
  return (
    <section aria-label="Duplicate review" style={{ marginBottom: '24px' }}>
      <h3>Possible duplicates</h3>
      {!saveDecision && <p>Review decisions are saved in this browser.</p>}
      {flagged.map(item => (
        <Button key={item.id} variant="secondary" onClick={() => setSelected(item.id)}>
          Compare {item.title || 'lead'}{decisionFor(item.id) === 'keep' ? ' (flag kept)' : ''}
        </Button>
      ))}
      {active && <DuplicateCompareModal isOpen lead={lead} candidate={active}
        onClose={() => close(active.id)}
        onKeep={(leadId, id) => save(leadId, id, 'keep')}
        onDismiss={(leadId, id) => save(leadId, id, 'dismiss')} />}
    </section>
  )
}

const cellStyle = {
  textAlign: 'left',
  verticalAlign: 'top',
  padding: '10px 8px',
  borderBottom: '1px solid var(--color-border)',
  overflowWrap: 'anywhere',
}

function FlagActions({ leadId, candidateId, onKeep, onDismiss }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)

  async function save(handler) {
    if (inFlight.current) return
    if (!leadId || !candidateId || typeof handler !== 'function') {
      setError('This decision cannot be saved for this lead pair.')
      return
    }
    inFlight.current = true
    setSaving(true)
    setError('')
    try {
      await handler(leadId, candidateId)
    } catch {
      setError('Could not confirm the flag decision. Please try again.')
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <footer aria-busy={saving} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '8px' }}>
        <Button variant="secondary" disabled={saving} onClick={() => save(onKeep)}>Keep flag</Button>
        <Button disabled={saving} onClick={() => save(onDismiss)}>Dismiss flag</Button>
      </footer>
    </>
  )
}

/**
 * The drawer supplies the lead and one flagged candidate. Decision handlers receive
 * (leadId, candidateId); the caller owns the flag and closes the modal after saving.
 */
export default function DuplicateCompareModal({ isOpen, lead, candidate, onClose, onKeep, onDismiss }) {
  const dialogRef = useRef(null)
  const titleId = useId()
  const visible = Boolean(isOpen && lead && candidate)

  useEffect(() => {
    if (!visible) return
    const dialog = dialogRef.current
    const opener = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (opener?.isConnected && document.activeElement === document.body) opener.focus()
    }
  }, [visible])

  if (!visible) return null

  function closeOnEscape(event) {
    if (event.key !== 'Escape') return
    // The underlying drawer also listens for Escape on window.
    event.stopPropagation()
    event.preventDefault()
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onKeyDown={closeOnEscape}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      style={{
        margin: 'auto', width: 'min(42rem, calc(100% - 24px))', maxHeight: '90vh',
        padding: 'clamp(12px, 3vw, 24px)', overflow: 'auto',
        border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)',
        boxShadow: 'var(--shadow-lg)', color: 'var(--color-text-main)',
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <h2 id={titleId} style={{ fontSize: '1.25rem' }}>Compare possible duplicates</h2>
        <Button variant="secondary" onClick={onClose}>Close</Button>
      </header>

      <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', margin: '16px 0' }}>
        <thead>
          <tr>
            <th scope="col" style={cellStyle}>Field</th>
            <th scope="col" style={cellStyle}>Current lead</th>
            <th scope="col" style={cellStyle}>Possible duplicate</th>
          </tr>
        </thead>
        <tbody>
          {fields.map(([label, read]) => {
            const current = read(lead)?.trim() || ''
            const other = read(candidate)?.trim() || ''
            const different = current !== other
            return (
              <tr key={label} style={different ? { backgroundColor: 'var(--color-score-medium-bg)' } : undefined}>
                <th scope="row" style={cellStyle}>
                  {label}
                  {different && <small style={{ display: 'block', fontWeight: 500 }}>{current && other ? 'Different' : 'Missing value'}</small>}
                </th>
                <td style={cellStyle}>{current || 'Not provided'}</td>
                <td style={cellStyle}>{other || 'Not provided'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <FlagActions key={JSON.stringify([lead.id, candidate.id])} leadId={lead.id} candidateId={candidate.id}
        onKeep={onKeep} onDismiss={onDismiss} />
    </dialog>
  )
}
