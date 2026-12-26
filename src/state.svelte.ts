import { untrack } from 'svelte'
import type { Clip } from './core/hand'
import type { DefaultMeta } from './core/default-data'
import type { FolderData } from './core/import/game-files/folder'
import { indexPack, PACK_SCHEMA_VERSION, type DataPack, type PackIndex } from './core/pack'
import {
  blankPlan,
  changedKeys,
  editOf,
  madeWith,
  planFile,
  readPlan,
  progressOf,
  readPlanFile,
  readProgress,
  readShared,
  same,
  sharedOf,
  undoOf,
  type Edit,
  type PlanDoc,
  type Progress,
  type Shared,
} from './core/plans'
import type { PlanInput } from './core/planner'
import {
  deletePack,
  deletePlan,
  listPacks,
  listPlans,
  loadPack,
  loadPlan,
  savePack,
  savePlan,
  type ImportWarnings,
  type PlanSummary,
  type StoredPack,
} from './storage'
import { COLORS, type Presence } from './core/presence'
import krakenUrl from './core/import/game-files/kraken.wasm?url'
import type { Identity, Peer, Room } from './sync.svelte'

export type LoadedPack = {
  id: string
  importedAt: number
  warnings: ImportWarnings
  /** Set when this is the default game data: when that was published. */
  publishedAt?: number
  pack: DataPack
  index: PackIndex
  /** Object URL per icon path. */
  iconUrls: Map<string, string>
}

const CURRENT_KEY = 'bottleneck.pack'
const PLAN_KEY = 'bottleneck.plan'
const ME_KEY = 'bottleneck.me'
/** The progress last set in any plan: new plans start from it. */
const PROGRESS_KEY = 'bottleneck.progress'
/** Where a plan's open windows are kept: they belong to this browser, not to the plan. */
export const windowsKey = (planId: string) => `bottleneck.windows.${planId}`
const newId = () => crypto.randomUUID()
/** A share link: the app's address with the room's key after `#join=`. */
const JOIN = /^#join=([0-9a-f-]{36})$/

/** The progress last set here, or null: none yet, or unreadable. */
export function storedProgress(): Progress | null {
  try {
    return readProgress(JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null'))
  } catch {
    return null // unreadable: new plans start blank
  }
}

/** Keeps `progress` as this browser's: new plans start from it. */
export const rememberProgress = (progress: Progress) =>
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progressOf(progress)))

/** This browser's name and colour in shared plans; a random pioneer the first time. */
function storedMe(): Identity {
  try {
    const { name, color } = JSON.parse(localStorage.getItem(ME_KEY) ?? '{}')
    if (typeof name === 'string' && name && Number.isInteger(color) && color >= 0 && color < COLORS)
      return { name, color }
  } catch {
    // unreadable: pick a new one
  }
  const me = {
    name: `Pioneer ${100 + Math.floor(Math.random() * 900)}`,
    color: Math.floor(Math.random() * COLORS),
  }
  localStorage.setItem(ME_KEY, JSON.stringify(me))
  return me
}

/** What someone else just changed, to light it up in their colour: keys as `changedKeys` gives them. */
export type Flash = { at: number; color: number; keys: ReadonlySet<string> }

/** The one plan kept in localStorage before plans were saved (roadmap M5); drop once no such browser is left. */
function legacyPlan(id: string): PlanDoc | null {
  const input = localStorage.getItem('bottleneck.planner')
  if (!input) return null
  try {
    const { custom, windows } = JSON.parse(localStorage.getItem('bottleneck.modules') ?? '{}')
    const old = { name: 'Plan 1', input: JSON.parse(input), modules: custom }
    if (windows) localStorage.setItem(windowsKey(id), JSON.stringify({ windows }))
    return { ...readPlan(old), id }
  } catch {
    return null // unreadable: start with a blank plan
  }
}

/** Where KModelerExporter writes its export, inside the game folder. */
const EXPORT = 'FactoryGame/KMods/ModelerExport/ProductionModeler.kdata'
const MAKE_EXPORT =
  'In Satisfactory with KModelerExporter installed, type /modeler-generate in chat, then import the folder again.'

const toStored = (
  pack: DataPack,
  icons: Map<string, Uint8Array>,
  warnings: string[],
): StoredPack => ({
  id: pack.source.dataVersion,
  importedAt: Date.now(),
  pack,
  icons: new Map(
    [...icons].map(([path, png]) => [path, new Blob([png as BlobPart], { type: 'image/png' })]),
  ),
  warnings: { export: warnings, folder: [] },
})

/** The export as game data, with what the game folder adds to it when it was picked. */
async function readExport(file: File, folder?: FolderData): Promise<StoredPack> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const { importKdata } = await import('./core/import/kdata')
  const { pack, icons, warnings } = importKdata(bytes, folder)
  return toStored(pack, icons, warnings)
}

/** The default game data's address on the Worker (docs/game-data.md#default-game-data). */
const DEFAULT_DATA = '/default-data'

async function openPicked(picked: File[]) {
  const [{ openFolder }, { loadKraken }, wasm] = await Promise.all([
    import('./core/import/game-files/folder'),
    import('./core/import/game-files/kraken'),
    fetch(krakenUrl).then((r) => r.arrayBuffer()),
  ])
  const files = picked.map((f) => ({
    path: f.webkitRelativePath || f.name,
    size: f.size,
    read: async (offset: number, length: number) =>
      new Uint8Array(await f.slice(offset, offset + length).arrayBuffer()),
  }))
  return openFolder(files, await loadKraken(wasm))
}

class AppState {
  current = $state.raw<LoadedPack | null>(null)
  /** The default game data on offer; null while none is known of. */
  defaultData = $state.raw<DefaultMeta | null>(null)
  /** Once what this browser holds is loaded: until then nobody knows whether there is game data. */
  started = $state(false)
  busy = $state(false)
  error = $state<string | null>(null)
  plans = $state.raw<PlanSummary[]>([])
  /** The open plan; the planner edits it in place and saves it. */
  plan = $state<PlanDoc | null>(null)
  /** The open plan's live connection, while it is shared. */
  room = $state.raw<Room | null>(null)
  /** Plan writes to IndexedDB under way, for the top bar's save status. */
  saving = $state(0)
  savedAt = $state<number | null>(null)
  saveFailed = $state(false)
  me = $state(storedMe())
  flash = $state.raw<Flash | null>(null)
  /** A spot to centre once, someone's pointer: the canvas it names takes it (ChainFlow). */
  jump = $state.raw<Presence['cursor']>(null)
  canUndo = $state(false)
  canRedo = $state(false)
  /** Hand-drawn nodes copied, to paste into this plan or another. */
  clip = $state.raw<Clip | null>(null)
  /** This browser's edits of the open plan since it opened, to undo and redo. */
  private undos: Edit[] = []
  private redos: Edit[] = []
  /** The shared fields as last saved or received: what differs at the next save is an edit made here. */
  private last: Shared | null = null

  async init() {
    void this.findDefault()
    await this.guard(async () => {
      // packs stored before imports replaced each other: the open one, else the newest
      const id = localStorage.getItem(CURRENT_KEY) ?? (await listPacks())[0]?.id
      if (id) await this.open(id)
      await this.openPlans()
      await this.joinLink()
    })
    this.started = true
  }

  private async findDefault() {
    try {
      const res = await fetch(`${DEFAULT_DATA}/meta.json`)
      if (res.ok) this.defaultData = await res.json()
    } catch {
      // offline, none published, or no Worker behind `pnpm dev`: the default is just not offered
    }
  }

  /** Downloads the default game data and keeps it like an import, in place of the game data here. */
  useDefault() {
    const meta = this.defaultData
    if (!meta) return
    return this.guard(async () => {
      const [{ readDefaultParts }, ...parts] = await Promise.all([
        import('./core/default-data'),
        ...Array.from({ length: meta.parts }, async (_, i) => {
          // by when it was published, not the pack's id: the same export published again
          // (a new reader, another schema) has other parts under the same id
          const res = await fetch(`${DEFAULT_DATA}/data.${i}?v=${meta.publishedAt}`)
          if (!res.ok) throw new Error(`Downloading the default game data failed (${res.status})`)
          return new Uint8Array(await res.arrayBuffer())
        }),
      ])
      const { pack, icons } = readDefaultParts(parts)
      await this.keepPack({ ...toStored(pack, icons, []), publishedAt: meta.publishedAt })
    })
  }

  /** Opens the last plan, or makes the first one. */
  private async openPlans() {
    this.plans = await listPlans()
    const last = localStorage.getItem(PLAN_KEY)
    const id = (this.plans.find((p) => p.id === last) ?? this.plans[0])?.id
    if (id) return this.openPlan(id)
    await this.add(
      legacyPlan(newId()) ?? blankPlan(newId(), 'Plan 1', storedProgress() ?? undefined),
    )
    localStorage.removeItem('bottleneck.planner')
    localStorage.removeItem('bottleneck.modules')
  }

  async openPlan(id: string) {
    const doc = await loadPlan(id)
    if (!doc) return
    this.room?.leave()
    this.room = null
    this.plan = doc
    this.last = sharedOf(doc)
    this.undos = []
    this.redos = []
    this.history()
    localStorage.setItem(PLAN_KEY, id)
    if (doc.room) this.connect(doc.room)
  }

  /** Saves the open plan here, and sends what changed to the others when it is shared. */
  save(plan: PlanDoc) {
    // the planner calls this from an effect: the save counters read here must not become its
    // dependencies, or every finished save would start the next one
    return untrack(() => {
      const now = sharedOf(plan)
      const edit = this.last && editOf(this.last, now)
      this.last = now
      if (edit) {
        this.undos = [...this.undos.slice(-99), edit]
        this.redos = []
        this.history()
      }
      this.room?.push(now)
      return this.store(plan)
    })
  }

  undo() {
    this.step(this.undos, this.redos, 'before')
  }

  redo() {
    this.step(this.redos, this.undos, 'after')
  }

  /** Takes back (or redoes) this browser's last edit, except what someone else changed since. */
  private step(from: Edit[], to: Edit[], back: keyof Edit) {
    const plan = this.plan
    const edit = from.pop()
    if (!plan || !edit) return
    to.push(edit)
    this.assign(plan, undoOf(sharedOf($state.snapshot(plan)), edit, back))
    this.last = sharedOf($state.snapshot(plan))
    this.history()
    void this.save($state.snapshot(plan))
  }

  private history() {
    this.canUndo = this.undos.length > 0
    this.canRedo = this.redos.length > 0
  }

  /** Sets shared fields on the open plan, each only if it differs. */
  private assign(
    plan: PlanDoc,
    { name, modules, hand, floor, built, design, oneFloor, madeWith: _, ...input }: Partial<Shared>,
  ) {
    if (name !== undefined && plan.name !== name) {
      plan.name = name
      this.plans = this.plans.map((p) => (p.id === plan.id ? { ...p, name } : p))
    }
    if (modules !== undefined && !same(plan.modules, modules)) plan.modules = modules
    if (hand !== undefined && !same(plan.hand ?? null, hand)) plan.hand = hand
    if (floor !== undefined && !same(plan.floor ?? null, floor)) plan.floor = floor
    if (built !== undefined && !same(plan.built ?? [], built)) plan.built = built
    if (design !== undefined && (plan.design ?? null) !== design) plan.design = design
    if (oneFloor !== undefined && (plan.oneFloor ?? false) !== oneFloor) plan.oneFloor = oneFloor
    for (const key of Object.keys(input) as (keyof PlanInput)[]) {
      if (!same(plan.input[key], input[key])) Object.assign(plan.input, { [key]: input[key] })
    }
  }

  /** Writes a plan to IndexedDB; a failure shows in the top bar and as an error. */
  private async store(plan: PlanDoc) {
    this.saving++
    try {
      await savePlan(plan)
      this.savedAt = Date.now()
      this.saveFailed = false
    } catch (e) {
      this.saveFailed = true
      this.error = `Saving failed: ${e instanceof Error ? e.message : e}`
    } finally {
      this.saving--
    }
  }

  /** Shares the open plan, if it isn't yet, and gives its link. */
  async sharePlan() {
    const plan = this.plan
    if (!plan) return
    if (!plan.room) {
      plan.room = newId()
      await this.save($state.snapshot(plan))
      this.plans = await listPlans()
      this.connect(plan.room)
    }
    return `${location.origin}${location.pathname}#join=${plan.room}`
  }

  /** Leaves the room: the plan here goes on as this browser's own; the others keep theirs. */
  async stopSharing() {
    const plan = this.plan
    if (!plan) return
    this.room?.leave()
    this.room = null
    plan.room = undefined
    await this.store($state.snapshot(plan))
    this.plans = await listPlans()
  }

  /** Opens the plan a share link points to, making a local copy the first time. */
  joinLink() {
    const room = JOIN.exec(location.hash)?.[1]
    if (!room) return
    history.replaceState(null, '', location.pathname + location.search)
    const known = this.plans.find((p) => p.room === room)
    if (known) return this.openPlan(known.id)
    return this.add({ ...blankPlan(newId(), 'Shared plan'), room })
  }

  jumpTo(cursor: Presence['cursor']) {
    this.jump = cursor
    // left untaken when no canvas shows (table view): dropped, not taken by one that opens later
    setTimeout(() => (this.jump = null))
  }

  setMe(me: Identity) {
    this.me = me
    localStorage.setItem(ME_KEY, JSON.stringify(me))
    this.room?.say()
  }

  /** Joins the plan's room; Yjs and the rest of the sync code load with the first shared plan. */
  private connect(room: string) {
    import('./sync.svelte').then(
      ({ Room }) => {
        // another plan opened, or sharing stopped, while it loaded
        if (this.plan?.room !== room || this.room) return
        this.room = new Room(
          room,
          () => ({
            ...sharedOf($state.snapshot(this.plan) ?? blankPlan('', '')),
            madeWith: this.current ? madeWith(this.current.pack) : undefined,
          }),
          (fields, by) => this.applyShared(fields, by),
          () => this.me,
        )
      },
      (e: unknown) => (this.error = `Joining the shared plan failed: ${e}`),
    )
  }

  /** Takes in what someone else changed, after checking it: it comes from outside. */
  private applyShared(fields: unknown, by: Peer | undefined) {
    const plan = this.plan
    if (!plan) return
    let shared: Shared
    try {
      shared = readShared(fields)
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      this.error = `A change from someone else in this plan was not valid, so it was left out.\n${why}`
      return
    }
    if (this.room) this.room.madeWith = shared.madeWith ?? null
    if (by) {
      const keys = changedKeys(sharedOf($state.snapshot(plan)), shared)
      if (keys.size) this.flash = { at: Date.now(), color: by.color, keys }
    }
    this.assign(plan, shared)
    // someone else's change: not an edit to undo here
    this.last = sharedOf($state.snapshot(plan))
    void this.store($state.snapshot(plan))
  }

  newPlan() {
    return this.guard(() =>
      this.add(blankPlan(newId(), `Plan ${this.plans.length + 1}`, storedProgress() ?? undefined)),
    )
  }

  copyPlan() {
    const plan = this.plan && $state.snapshot(this.plan)
    if (plan)
      return this.guard(() =>
        // a copy is this browser's own, even of a shared plan
        this.add({ ...plan, id: newId(), name: `${plan.name} (copy)`, room: undefined }),
      )
  }

  renamePlan(name: string) {
    const plan = this.plan
    if (!plan) return
    plan.name = name
    return this.guard(async () => {
      await this.save($state.snapshot(plan))
      this.plans = await listPlans()
    })
  }

  removePlan() {
    const plan = this.plan
    if (!plan) return
    return this.guard(async () => {
      await deletePlan(plan.id)
      localStorage.removeItem(windowsKey(plan.id))
      this.plan = null
      await this.openPlans()
    })
  }

  exportPlan() {
    if (!this.plan) return
    const file = new Blob([planFile($state.snapshot(this.plan))], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = `${this.plan.name}.bottleneck.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href))
  }

  importPlan(file: File) {
    return this.guard(async () => this.add(readPlanFile(await file.text(), newId())))
  }

  private async add(plan: PlanDoc) {
    await savePlan(plan)
    this.plans = await listPlans()
    await this.openPlan(plan.id)
  }

  /** A `.kdata` dropped on the window: game data without building ports. */
  importFile(file: File) {
    return this.guard(async () => this.keepPack(await readExport(file)))
  }

  /**
   * The game folder the user picked: KModelerExporter's export in it, then the building
   * ports of that game data. Without an export, the ports go to the current game data.
   */
  importFolder(list: FileList) {
    // copied now: a FileList is live, and clearing the input that gave it empties it
    const picked = [...list]
    return this.guard(async () => {
      const exported = picked.find((f) => f.webkitRelativePath.endsWith(EXPORT))
      const notes: string[] = []
      // the folder first: what it holds besides the export goes into the export's import
      let folder: Awaited<ReturnType<typeof openPicked>> | undefined
      let unread: string | undefined
      try {
        folder = await openPicked(picked)
      } catch (e) {
        if (!exported) throw e
        unread = `Ports not read: ${e instanceof Error ? e.message : String(e)}`
      }
      let stored = exported
        ? await readExport(exported, folder?.data)
        : this.current && (await loadPack(this.current.id))
      if (!stored)
        throw new Error(`No game data in this folder: ${EXPORT} is missing. ${MAKE_EXPORT}`)
      if (!exported) {
        const when = new Date(stored.importedAt).toLocaleString()
        notes.push(
          `No export in this folder: ports read for the game data imported ${when}. ${MAKE_EXPORT}`,
        )
      }
      const pack = stored.pack
      if (folder) {
        const { machines, warnings } = await folder.built(pack.machines)
        const mods = folder.mods
        const missing = pack.mods.filter((m) => m !== 'FactoryGame' && !mods.includes(m))
        if (missing.length)
          notes.push(`The folder lacks mods this game data uses: ${missing.join(', ')}`)
        notes.push(...folder.warnings, ...warnings)
        stored = { ...stored, pack: { ...pack, machines } }
      } else if (unread) notes.push(unread)
      await this.keepPack({
        ...stored,
        warnings: { export: stored.warnings?.export ?? [], folder: notes },
      })
    })
  }

  /** Saves an import as the only game data: each import replaces the last. */
  private async keepPack(stored: StoredPack) {
    await savePack(stored)
    for (const p of await listPacks()) if (p.id !== stored.id) await deletePack(p.id)
    this.show(stored)
  }

  private async open(id: string) {
    const stored = await loadPack(id)
    if (stored && stored.pack.schemaVersion !== PACK_SCHEMA_VERSION) {
      this.show(null)
      this.error = 'This game data was imported by an older version of the app: import it again.'
    } else if (stored) this.show(stored)
    else localStorage.removeItem(CURRENT_KEY)
  }

  private show(stored: StoredPack | null) {
    this.current?.iconUrls.forEach((url) => URL.revokeObjectURL(url))
    this.current = stored && {
      id: stored.id,
      importedAt: stored.importedAt,
      warnings: stored.warnings ?? { export: [], folder: [] },
      publishedAt: stored.publishedAt,
      pack: stored.pack,
      index: indexPack(stored.pack),
      iconUrls: new Map([...stored.icons].map(([path, blob]) => [path, URL.createObjectURL(blob)])),
    }
    if (stored) localStorage.setItem(CURRENT_KEY, stored.id)
    else localStorage.removeItem(CURRENT_KEY)
    // asks the browser not to clear game data and plans when the disk runs short; it may say no
    if (stored) void navigator.storage?.persist?.()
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
