import * as Y from 'yjs'
import { same, type MadeWith, type Shared } from './core/plans'

export type RoomStatus = 'connecting' | 'live' | 'offline'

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

  readonly id: string
  private local: () => Shared
  private onChange: (fields: unknown) => void
  private doc = new Y.Doc()
  private fields = this.doc.getMap<unknown>('plan')
  private socket: WebSocket | null = null
  /** Until the room's state has arrived, the fields here would overwrite it: nothing is sent. */
  private synced = false
  private retries = 0
  private left = false

  /**
   * `local` gives the plan's fields here, for a room that turns out empty; `onChange`
   * gets every field, unchecked, whenever someone else changed one.
   */
  constructor(id: string, local: () => Shared, onChange: (fields: unknown) => void) {
    this.id = id
    this.local = local
    this.onChange = onChange
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === REMOTE) return
      if (this.socket?.readyState !== WebSocket.OPEN) return void (this.waiting = true)
      this.socket.send(bytes(update))
      this.pending++
    })
    this.fields.observe((event) => {
      if (event.transaction.origin === REMOTE) this.onChange(this.fields.toJSON())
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

  leave() {
    this.left = true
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
      if (typeof e.data === 'string') {
        const { peers, saved } = JSON.parse(e.data) as { peers?: unknown; saved?: unknown }
        if (typeof peers === 'number') this.peers = peers
        if (saved === true) this.pending = Math.max(0, this.pending - 1)
        return
      }
      Y.applyUpdate(this.doc, new Uint8Array(e.data), REMOTE)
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
      this.status = 'offline'
      setTimeout(() => this.connect(), Math.min(30_000, 1000 * 2 ** this.retries++))
    }
  }
}
