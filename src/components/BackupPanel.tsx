import { useRef, useState } from 'react'
import { backupFileName, createBackup, parseBackup, restoreBackup } from '../backup'
import { saveFile } from '../platform'

const LAST_BACKUP_KEY = 'paperhaven:lastBackup'

export function BackupPanel() {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(() => localStorage.getItem(LAST_BACKUP_KEY))
  const fileRef = useRef<HTMLInputElement>(null)

  const backup = async () => {
    setBusy(true)
    try {
      setStatus('Preparing backup…')
      const blob = await createBackup((done, total) => setStatus(`Packing PDFs ${done} of ${total}…`))
      if (await saveFile(backupFileName(), blob)) {
        const now = new Date().toISOString()
        localStorage.setItem(LAST_BACKUP_KEY, now)
        setLast(now)
        setStatus(`Backup saved (${blob.size < 1_048_576 ? `${Math.max(1, Math.round(blob.size / 1024))} KB` : `${(blob.size / 1_048_576).toFixed(1)} MB`}).`)
      } else setStatus('')
    } catch (e) {
      setStatus(`Backup failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    } finally {
      setBusy(false)
    }
  }

  const restore = async (file: File) => {
    setBusy(true)
    try {
      setStatus('Reading backup…')
      const data = parseBackup(await file.text())
      const s = await restoreBackup(data)
      const parts = [
        `${s.papers} paper${s.papers === 1 ? '' : 's'}`,
        `${s.projects} project${s.projects === 1 ? '' : 's'}`,
        `${s.pdfs} PDF${s.pdfs === 1 ? '' : 's'}`,
        `${s.highlights} highlight${s.highlights === 1 ? '' : 's'}`,
        `${s.notes} note${s.notes === 1 ? '' : 's'}`,
      ]
      if (!s.papers && !s.projects) {
        setStatus('Nothing new to add: everything in this backup is already in your library.')
        return
      }
      setStatus(`Restored ${parts.join(', ')}.${s.skipped ? ` ${s.skipped} item(s) you already had were kept as they are.` : ''}`)
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Restore failed.')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div className="backup-panel">
      <div className="section-head">
        <span>Backup</span>
      </div>
      <div className="backup-actions">
        <button disabled={busy} onClick={backup} title="Save your whole library, PDFs included, to one file">
          Save backup
        </button>
        <button disabled={busy} onClick={() => fileRef.current?.click()} title="Add papers from a backup file">
          Restore
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])}
        />
      </div>
      <p className="hint">
        {status ||
          (last
            ? `Last backup: ${new Date(last).toLocaleDateString()}`
            : 'Your library lives only on this computer. Save a backup now and then.')}
      </p>
    </div>
  )
}
