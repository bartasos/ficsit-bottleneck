import type { DataPack } from './core/pack'

/** An imported data pack as kept in IndexedDB. Re-importing the same export replaces it. */
export type StoredPack = {
  id: string
  importedAt: number
  pack: DataPack
  icons: Map<string, Blob>
}

export type PackSummary = Omit<StoredPack, 'pack' | 'icons'> & { mods: string[] }

const STORE = 'packs'
let db: Promise<IDBDatabase> | undefined

function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('bottleneck', 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return db
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const tx = (await open()).transaction(STORE, mode)
  const req = action(tx.objectStore(STORE))
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result)
    tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
  })
}

export async function listPacks(): Promise<PackSummary[]> {
  const all = await run<StoredPack[]>('readonly', (s) => s.getAll())
  return all
    .map(({ id, importedAt, pack }) => ({ id, importedAt, mods: pack.mods }))
    .sort((a, b) => b.importedAt - a.importedAt)
}

export const loadPack = (id: string) => run<StoredPack | undefined>('readonly', (s) => s.get(id))
export const savePack = (pack: StoredPack) => run('readwrite', (s) => s.put(pack))
export const deletePack = (id: string) => run('readwrite', (s) => s.delete(id))
