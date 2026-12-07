// The current story survives reloads and app switches: project JSON plus each media file, in IndexedDB.
import { createStore, del, get, set } from 'idb-keyval'
import { resource, restoreMedia } from './media'
import type { Project } from './model'

const store = createStore('storylab', 'draft')
const saved = new Set<string>()

export async function saveDraft(p: Project) {
  for (const m of p.items) {
    if (saved.has(m.id)) continue
    const blob = resource(m.id)?.blob
    if (blob) {
      await set(`media:${m.id}`, blob, store)
      saved.add(m.id)
    }
  }
  for (const id of [...saved]) {
    if (!p.items.some((m) => m.id === id)) {
      await del(`media:${id}`, store)
      saved.delete(id)
    }
  }
  await set('project', p, store)
}

export const hasDraft = async () => !!((await get<Project>('project', store))?.items.length)

/** Load the saved story. Media that can no longer be opened is dropped, and its count returned. */
export async function loadDraft(): Promise<{ project: Project; missing: number } | null> {
  const p = await get<Project>('project', store)
  if (!p?.items.length) return null
  const ok: string[] = []
  for (const m of p.items) {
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
      audioFrom: p.audioFrom && ok.includes(p.audioFrom) ? p.audioFrom : null,
    },
    missing: p.items.length - items.length,
  }
}

export async function clearDraft() {
  for (const id of saved) await del(`media:${id}`, store)
  saved.clear()
  await del('project', store)
}
