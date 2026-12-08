import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, createProject, deleteProject } from '../db'
import { BackupPanel } from './BackupPanel'

export type View = { kind: 'search' } | { kind: 'all' } | { kind: 'bookmarked' } | { kind: 'unfiled' } | { kind: 'project'; id: string }

interface Props {
  view: View
  onView: (v: View) => void
}

export function Sidebar({ view, onView }: Props) {
  const projects = useLiveQuery(() => db.projects.orderBy('createdAt').toArray(), []) ?? []
  const papers = useLiveQuery(() => db.papers.toArray(), []) ?? []
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)

  const counts = {
    all: papers.length,
    bookmarked: papers.filter((p) => p.bookmarked).length,
    unfiled: papers.filter((p) => p.projectIds.length === 0).length,
  }
  const projectCount = (id: string) => papers.filter((p) => p.projectIds.includes(id)).length

  const submit = async () => {
    const n = name.trim()
    if (n) onView({ kind: 'project', id: await createProject(n) })
    setName('')
    setAdding(false)
  }

  const is = (v: View) => view.kind === v.kind && (v.kind !== 'project' || (view.kind === 'project' && view.id === v.id))

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="logo">📚</span> PaperHaven
      </div>
      <nav>
        <button className={is({ kind: 'search' }) ? 'nav active find' : 'nav find'} onClick={() => onView({ kind: 'search' })}>
          <span>🔍 Find papers</span>
        </button>
      </nav>
      <div className="section-head">
        <span>Library</span>
      </div>
      <nav>
        <button className={is({ kind: 'all' }) ? 'nav active' : 'nav'} onClick={() => onView({ kind: 'all' })}>
          <span>All papers</span>
          <span className="count">{counts.all}</span>
        </button>
        <button
          className={is({ kind: 'bookmarked' }) ? 'nav active' : 'nav'}
          onClick={() => onView({ kind: 'bookmarked' })}
        >
          <span>★ Bookmarked</span>
          <span className="count">{counts.bookmarked}</span>
        </button>
        <button className={is({ kind: 'unfiled' }) ? 'nav active' : 'nav'} onClick={() => onView({ kind: 'unfiled' })}>
          <span>Not in a project</span>
          <span className="count">{counts.unfiled}</span>
        </button>
      </nav>

      <div className="section-head">
        <span>Projects</span>
        <button className="icon" title="New project" onClick={() => setAdding(true)}>
          +
        </button>
      </div>
      <nav>
        {adding && (
          <input
            autoFocus
            className="inline-input"
            placeholder="Project name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
              if (e.key === 'Escape') setAdding(false)
            }}
            onBlur={submit}
          />
        )}
        {projects.map((p) =>
          editing === p.id ? (
            <input
              key={p.id}
              autoFocus
              className="inline-input"
              defaultValue={p.name}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                if (e.key === 'Escape') setEditing(null)
              }}
              onBlur={async (e) => {
                const n = e.target.value.trim()
                if (n) await db.projects.update(p.id, { name: n })
                setEditing(null)
              }}
            />
          ) : (
            <div key={p.id} className="project-row">
              <button
                className={is({ kind: 'project', id: p.id }) ? 'nav active' : 'nav'}
                onClick={() => onView({ kind: 'project', id: p.id })}
                onDoubleClick={() => setEditing(p.id)}
              >
                <span>
                  <span className="dot" style={{ background: p.color }} />
                  {p.name}
                </span>
                <span className="count">{projectCount(p.id)}</span>
              </button>
              <div className="row-actions">
                <button className="icon small" title="Rename" onClick={() => setEditing(p.id)}>
                  ✎
                </button>
                <button
                  className="icon small"
                  title="Delete project (papers are kept)"
                  onClick={async () => {
                    if (confirm(`Delete project "${p.name}"? Its papers stay in your library.`)) {
                      await deleteProject(p.id)
                      if (is({ kind: 'project', id: p.id })) onView({ kind: 'all' })
                    }
                  }}
                >
                  ×
                </button>
              </div>
            </div>
          ),
        )}
        {projects.length === 0 && !adding && <p className="hint">Create a project to group papers.</p>}
      </nav>
      <BackupPanel />
    </aside>
  )
}
