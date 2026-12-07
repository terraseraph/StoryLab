// The current story survives reloads and app switches: project JSON plus each media file, in IndexedDB.
import { createStore, del, get, set } from 'idb-keyval'
import { registerBlob, resource, restoreMedia } from './media'
import { normalize, type Project } from './model'

const audioIds = (p: Project) => [p.music?.id, p.voice?.id].filter((x): x is string => !!x)

const store = createStore('storylab', 'draft')
const saved = new Set<string>()

export async function saveDraft(p: Project) {
  const ids = [...p.items.map((m) => m.id), ...audioIds(p)]
  for (const id of ids) {
    if (saved.has(id)) continue
    const blob = resource(id)?.blob
    if (blob) {
      await set(`media:${id}`, blob, store)
      saved.add(id)
    }
  }
  for (const id of [...saved]) {
    if (!ids.includes(id)) {
      await del(`media:${id}`, store)
      saved.delete(id)
    }
  }
  await set('project', p, store)
}

export const hasDraft = async () => !!(await get<Project>('project', store))

/** Load the saved story. Media that can no longer be opened is dropped, and its count returned. */
export async function loadDraft(): Promise<{ project: Project; missing: number } | null> {
  const stored = await get<Project>('project', store)
  if (!stored) return null
  const p = normalize(stored)
  for (const a of [p.music, p.voice]) {
    if (!a) continue
    const blob = await get<Blob>(`media:${a.id}`, store)
    if (blob) {
      registerBlob(a.id, blob)
      saved.add(a.id)
    }
  }
  const ok: string[] = []
  for (const m of p.items) {
    if (m.kind === 'color') {
      ok.push(m.id)
      continue
    }
    const blob = await get<Blob>(`media:${m.id}`, store)
    if (!blob) continue
    try {
      await restoreMedia(m, blob)
      ok.push(m.id)
      saved.add(m.id)
    } catch {
      /* dropped below */
    }
  }
  const items = p.items.filter((m) => ok.includes(m.id))
  return {
    project: {
      ...p,
      items,
      order: p.order.filter((id) => ok.includes(id)),
      rects: p.order.every((id) => ok.includes(id)) ? p.rects : null,
      layers: p.layers.filter((l) => l.type === 'text' || ok.includes(l.itemId)),
      audioFrom: p.audioFrom && ok.includes(p.audioFrom) ? p.audioFrom : null,
      music: p.music && resource(p.music.id) ? p.music : null,
      voice: p.voice && resource(p.voice.id) ? p.voice : null,
    },
    missing: p.items.length - items.length,
  }
}

export async function clearDraft() {
  for (const id of saved) await del(`media:${id}`, store)
  saved.clear()
  await del('project', store)
}
