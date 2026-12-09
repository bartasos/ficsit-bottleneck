import type { DataPack } from './core/pack'
import type { PlanDoc } from './core/plans'

/** What the last import had to say about the export and about the game folder. */
export type ImportWarnings = { export: string[]; folder: string[] }

/** An imported data pack as kept in IndexedDB. Only the latest import is kept. */
export type StoredPack = {
  id: string
  importedAt: number
  pack: DataPack
  icons: Map<string, Blob>
  /** Absent in packs stored before it was kept. */
  warnings?: ImportWarnings
  /** When the default game data was published, if this is it and not the user's own import. */
  publishedAt?: number
}

export type PackSummary = Pick<StoredPack, 'id' | 'importedAt'>
export type PlanSummary = Pick<PlanDoc, 'id' | 'name' | 'room'>

type Store = 'packs' | 'plans'
let db: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('bottleneck', 2)
    req.onupgradeneeded = () => {
      for (const store of ['packs', 'plans'] satisfies Store[]) {
        if (!req.result.objectStoreNames.contains(store)) {
          req.result.createObjectStore(store, { keyPath: 'id' })
        }
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return db
}

async function run<T>(
  store: Store,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const tx = (await open()).transaction(store, mode)
  const req = action(tx.objectStore(store))
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
  })
}

export async function listPacks(): Promise<PackSummary[]> {
  const all = await run<StoredPack[]>('packs', 'readonly', (s) => s.getAll())
  return all
    .map(({ id, importedAt }) => ({ id, importedAt }))
    .sort((a, b) => b.importedAt - a.importedAt)
}

export const loadPack = (id: string) =>
  run<StoredPack | undefined>('packs', 'readonly', (s) => s.get(id))
export const savePack = (pack: StoredPack) => run('packs', 'readwrite', (s) => s.put(pack))
export const deletePack = (id: string) => run('packs', 'readwrite', (s) => s.delete(id))

export async function listPlans(): Promise<PlanSummary[]> {
  const all = await run<PlanDoc[]>('plans', 'readonly', (s) => s.getAll())
  return all
    .map(({ id, name, room }) => ({ id, name, room }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const loadPlan = (id: string) =>
  run<PlanDoc | undefined>('plans', 'readonly', (s) => s.get(id))
export const savePlan = (plan: PlanDoc) => run('plans', 'readwrite', (s) => s.put(plan))
export const deletePlan = (id: string) => run('plans', 'readwrite', (s) => s.delete(id))
