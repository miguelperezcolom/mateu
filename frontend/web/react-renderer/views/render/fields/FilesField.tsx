import React, { useRef, useState } from 'react'
import { Button, IconButton, Text } from '@kit'
import { XIcon } from '@kit/icons'
import type { MateuViewController } from '@rn/core/MateuViewController'
import { uploadedId } from '@rn/core/uploadEndpoint'
import { tx } from '@mr/i18n/texts'

export interface StoredFile { id: string; name: string }

const filesOf = (value: unknown): StoredFile[] =>
  Array.isArray(value) ? value.filter((f): f is StoredFile => !!f && typeof f === 'object' && 'id' in f) : []

/** A `file` field: each picked file goes to /upload (multipart/form-data) and the value keeps `[{id, name}]`. */
export function FilesField({ value, editable, api, onChange, a11y }: {
  value: unknown
  editable: boolean
  api: MateuViewController['session']['api']
  onChange: (files: StoredFile[]) => void
  a11y?: Record<string, unknown>
}) {
  const files = filesOf(value)
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState<string[]>([])
  const [failed, setFailed] = useState<string[]>([])
  const take = async (picked: File[]) => {
    setFailed([])
    let kept = files
    for (const file of picked) {
      setUploading((u) => [...u, file.name])
      const id = await uploadedId(api, { name: file.name, body: file })
      setUploading((u) => u.filter((n) => n !== file.name))
      if (id) onChange(kept = [...kept, { id, name: file.name }])
      else setFailed((f) => [...f, file.name])
    }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--base-size-4, 4px)', minWidth: 0 }}
      onDragOver={(e) => { if (editable) e.preventDefault() }}
      onDrop={(e) => { if (!editable) return; e.preventDefault(); void take([...e.dataTransfer.files]) }}>
      {files.map((file) => (
        <span key={file.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--base-size-4, 4px)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
          <Text>{file.name}</Text>
          {editable && <IconButton variant="invisible" size="small" icon={XIcon} aria-label={tx('removeNamed', { name: file.name })} onClick={() => onChange(files.filter((f) => f !== file))} />}
        </span>
      ))}
      {uploading.map((name) => <Text key={name} className="mv-muted" role="status">{name} — {tx('uploading')}</Text>)}
      {failed.map((name) => <Text key={name} role="alert" style={{ color: 'var(--fgColor-danger)' }}>{name}: {tx('uploadFailed')}</Text>)}
      {!editable && files.length === 0 && <Text>—</Text>}
      {editable && (
        <>
          <input ref={input} type="file" multiple hidden onChange={(e) => { const picked = [...(e.target.files ?? [])]; e.target.value = ''; void take(picked) }} />
          <Button {...a11y} onClick={() => input.current?.click()}>{tx('chooseFiles')}</Button>
        </>
      )}
    </div>
  )
}
