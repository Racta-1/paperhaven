import { useState } from 'react'

interface Props {
  tags: string[]
  suggestions: string[]
  onChange: (tags: string[]) => void
}

export function TagEditor({ tags, suggestions, onChange }: Props) {
  const [value, setValue] = useState('')
  const add = (t: string) => {
    const tag = t.trim().toLowerCase()
    if (tag && !tags.includes(tag)) onChange([...tags, tag])
    setValue('')
  }
  const listId = 'tag-suggestions'
  return (
    <div className="tag-editor">
      {tags.map((t) => (
        <span key={t} className="tag">
          #{t}
          <button aria-label={`Remove tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        list={listId}
        value={value}
        placeholder="Add tag…"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            add(value)
          } else if (e.key === 'Backspace' && !value && tags.length) onChange(tags.slice(0, -1))
        }}
        onBlur={() => value && add(value)}
      />
      <datalist id={listId}>
        {suggestions
          .filter((s) => !tags.includes(s))
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
    </div>
  )
}
