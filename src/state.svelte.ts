import { importKdata } from './core/import/kdata'
import { indexPack, PACK_SCHEMA_VERSION, type DataPack, type PackIndex } from './core/pack'
import {
  deletePack,
  listPacks,
  loadPack,
  savePack,
  type PackSummary,
  type StoredPack,
} from './storage'

export type LoadedPack = {
  id: string
  pack: DataPack
  index: PackIndex
  /** Object URL per icon path. */
  iconUrls: Map<string, string>
}

const CURRENT_KEY = 'bottleneck.pack'

class AppState {
  packs = $state.raw<PackSummary[]>([])
  current = $state.raw<LoadedPack | null>(null)
  busy = $state(false)
  error = $state<string | null>(null)
  warnings = $state.raw<string[]>([])

  async init() {
    await this.guard(async () => {
      this.packs = await listPacks()
      const id = localStorage.getItem(CURRENT_KEY) ?? this.packs[0]?.id
      if (id) await this.select(id)
    })
  }

  importFile(file: File) {
    return this.guard(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const { pack, icons, warnings } = importKdata(bytes)
      const stored: StoredPack = {
        id: pack.source.dataVersion,
        importedAt: Date.now(),
        pack,
        icons: new Map(
          [...icons].map(([path, png]) => [
            path,
            new Blob([png as BlobPart], { type: 'image/png' }),
          ]),
        ),
      }
      await savePack(stored)
      this.packs = await listPacks()
      this.warnings = warnings
      this.show(stored)
    })
  }

  async select(id: string) {
    const stored = await loadPack(id)
    if (stored && stored.pack.schemaVersion !== PACK_SCHEMA_VERSION) {
      this.show(null)
      this.error = 'This game data was imported by an older version of the app: import it again.'
    } else if (stored) this.show(stored)
    else localStorage.removeItem(CURRENT_KEY)
  }

  remove(id: string) {
    return this.guard(async () => {
      await deletePack(id)
      this.packs = await listPacks()
      if (this.current?.id === id) {
        this.show(null)
        if (this.packs[0]) await this.select(this.packs[0].id)
      }
    })
  }

  private show(stored: StoredPack | null) {
    this.current?.iconUrls.forEach((url) => URL.revokeObjectURL(url))
    this.current = stored && {
      id: stored.id,
      pack: stored.pack,
      index: indexPack(stored.pack),
      iconUrls: new Map([...stored.icons].map(([path, blob]) => [path, URL.createObjectURL(blob)])),
    }
    if (stored) localStorage.setItem(CURRENT_KEY, stored.id)
    else localStorage.removeItem(CURRENT_KEY)
  }

  private async guard(work: () => Promise<void>) {
    this.busy = true
    this.error = null
    try {
      await work()
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e)
    } finally {
      this.busy = false
    }
  }
}

export const app = new AppState()
