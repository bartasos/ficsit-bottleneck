import { untrack } from 'svelte'
import * as Y from 'yjs'
import { same, type MadeWith, type Shared } from './core/plans'
import { readPresence, type Presence } from './core/presence'

export type RoomStatus = 'connecting' | 'live' | 'offline'
/** Someone else in the room: their connection's id and what they show. */
export type Peer = Presence & { id: string }
/** This browser's name and signature colour. */
export type Identity = Pick<Presence, 'name' | 'color'>

/** Marks changes that came through the relay, so they are not sent back. */
const REMOTE = Symbol('remote')
/** Yjs encodes into plain ArrayBuffers, typed loosely as ArrayBufferLike. */
const bytes = (update: Uint8Array) => update as Uint8Array<ArrayBuffer>

/**
 * The live connection of one shared plan (docs/collaboration.md): a Yjs map of the
 * shared fields, kept in step with everyone in the room through the relay Worker.
 */
export class Room {
  status = $state<RoomStatus>('connecting')
  /** People in the room, this browser included. */
  peers = $state(1)
  /** The game data the plan was shared from, once someone else's fields arrived. */
  madeWith = $state.raw<MadeWith | null>(null)
  /** Edits sent and not yet confirmed stored by the room. */
  pending = $state(0)
  /** Edits made while disconnected: they go with the next connection. */
  waiting = $state(false)
  /** The others, as far as they told us who they are. */
  others = $state.raw<Peer[]>([])

  readonly id: string
  private local: () => Shared
  private onChange: (fields: unknown, by: Peer | undefined) => void
  private identity: () => Identity
  private cursor: Presence['cursor'] = null
  private selected: Presence['selected'] = null
  private sayLater: ReturnType<typeof setTimeout> | undefined
  /** Who made the update that arrives next: the relay says so just before it. */
  private by: string | null = null
  private doc = new Y.Doc()
  private fields = this.doc.getMap<unknown>('plan')
  private socket: WebSocket | null = null
  /** Until the room's state has arrived, the fields here would overwrite it: nothing is sent. */
  private synced = false
  private retries = 0
  private left = false

  /**
   * `local` gives the plan's fields here, for a room that turns out empty; `onChange`
   * gets every field, unchecked, whenever someone else changed one, and who it was.
   */
  constructor(
    id: string,
    local: () => Shared,
    onChange: (fields: unknown, by: Peer | undefined) => void,
    identity: () => Identity,
  ) {
    this.id = id
    this.local = local
    this.onChange = onChange
    this.identity = identity
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE) return
      if (this.socket?.readyState !== WebSocket.OPEN) return void (this.waiting = true)
      this.socket.send(bytes(update))
      this.pending++
    })
    this.fields.observe((event) => {
      if (event.transaction.origin !== REMOTE) return
      this.onChange(
        this.fields.toJSON(),
        this.others.find((p) => p.id === this.by),
      )
    })
    this.connect()
  }

  /** Writes the fields that differ; edits to different fields merge, the same field is last-writer-wins. */
  push(shared: Partial<Shared>) {
    if (!this.synced) return
    this.doc.transact(() => {
      for (const [key, value] of Object.entries(shared)) {
        if (value !== undefined && !same(this.fields.get(key), value)) this.fields.set(key, value)
      }
    })
  }

  /** Where this person's pointer is; sent at most every 80 ms. */
  point(cursor: Presence['cursor']) {
    this.cursor = cursor
    this.sayLater ??= setTimeout(() => {
      this.sayLater = undefined
      this.say()
    }, 80)
  }

  /** What this person selected on a canvas; clearing a canvas leaves another one's selection shown. */
  select(canvas: string, ids: string[]) {
    if (!ids.length && this.selected?.canvas !== canvas) return
    this.selected = ids.length ? { canvas, ids } : null
    this.say()
  }

  /** Shows the others this person's presence as it is now. */
  say() {
    if (this.socket?.readyState !== WebSocket.OPEN) return
    // Svelte Flow may report a selection from inside an effect: the name must not become its dependency
    const presence: Presence = {
      ...untrack(this.identity),
      cursor: this.cursor,
      selected: this.selected,
    }
    this.socket.send(JSON.stringify({ presence }))
  }

  leave() {
    this.left = true
    clearTimeout(this.sayLater)
    this.socket?.close()
    this.doc.destroy()
  }

  private connect() {
    if (this.left) return
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
    const socket = new WebSocket(`${scheme}://${location.host}/sync/${this.id}`)
    socket.binaryType = 'arraybuffer'
    this.socket = socket
    this.status = 'connecting'
    // the whole state, so edits made while away reach the room; Yjs ignores what it has
    socket.onopen = () => {
      socket.send(bytes(Y.encodeStateAsUpdate(this.doc)))
      this.pending = 1
      this.waiting = false
    }
    socket.onmessage = (e: MessageEvent<ArrayBuffer | string>) => {
      if (typeof e.data === 'string') return this.control(e.data)
      Y.applyUpdate(this.doc, new Uint8Array(e.data), REMOTE)
      this.by = null
      if (!this.synced) {
        this.synced = true
        if (this.fields.size === 0) this.push(this.local())
      }
      this.retries = 0
      this.status = 'live'
    }
    socket.onclose = () => {
      if (this.left) return
      // unconfirmed edits may not have arrived: the next connection sends the whole state
      if (this.pending) this.waiting = true
      this.pending = 0
      this.others = [] // they say who they are again when this browser is back
      this.status = 'offline'
      setTimeout(() => this.connect(), Math.min(30_000, 1000 * 2 ** this.retries++))
    }
  }

  /** The relay's text messages: counts, confirmations, and who is here doing what. */
  private control(text: string) {
    const m = JSON.parse(text) as Record<string, unknown>
    if (typeof m.peers === 'number') this.peers = m.peers
    if (m.saved === true) this.pending = Math.max(0, this.pending - 1)
    if (typeof m.by === 'string') this.by = m.by
    // whoever joins needs to hear from everyone, this browser included
    if (typeof m.joined === 'string') this.say()
    if (typeof m.gone === 'string') this.others = this.others.filter((p) => p.id !== m.gone)
    if (typeof m.id === 'string') {
      const presence = readPresence(m.presence)
      const id = m.id
      if (presence) this.others = [...this.others.filter((p) => p.id !== id), { ...presence, id }]
    }
  }
}
