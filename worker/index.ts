// The collaboration relay (docs/collaboration.md): one Durable Object per shared plan
// keeps its Yjs state and passes every edit on to everyone else in the room.
// Also hands out the default game data from KV (docs/game-data.md#default-game-data).
import { DurableObject } from 'cloudflare:workers'
import * as Y from 'yjs'

/** `DEFAULT_DATA` is absent until its KV namespace is made (docs/build.md#default-game-data). */
type Env = { ROOMS: DurableObjectNamespace<PlanRoom>; DEFAULT_DATA?: KVNamespace }

/** The hosted default game data (docs/game-data.md#default-game-data): what it is, its parts, and icons on their own. */
const DEFAULT_DATA = /^\/default-data\/(meta\.json|(?:data|art)\.\d+)$/

/** A room is named by the share link's key: a random UUID. */
const ROOM = /^\/sync\/([0-9a-f-]{36})$/
/** A plan's whole history is a few KB; anything far bigger is not a plan. */
const MAX_UPDATE = 512 * 1024
/** Presence is a name, a cursor and a selection. */
const MAX_PRESENCE = 32 * 1024

/** Who a connection is: a short id the others know it by, kept through hibernation. */
const idOf = (ws: WebSocket) => (ws.deserializeAttachment() as { id: string }).id

export class PlanRoom extends DurableObject<Env> {
  private doc = new Y.Doc()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // runs again after hibernation, so the doc always comes back from storage
    void ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<Uint8Array>('doc')
      if (saved) Y.applyUpdate(this.doc, saved)
    })
  }

  fetch(request: Request): Response {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected a WebSocket', { status: 426 })
    }
    const { 0: client, 1: server } = new WebSocketPair()
    this.ctx.acceptWebSocket(server)
    const id = crypto.randomUUID().slice(0, 8)
    server.serializeAttachment({ id })
    server.send(Y.encodeStateAsUpdate(this.doc))
    this.count({ joined: id })
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message === 'string') return this.relayPresence(ws, message)
    if (message.byteLength > MAX_UPDATE) return ws.close(1009, 'Update too big')
    const update = new Uint8Array(message)
    try {
      Y.applyUpdate(this.doc, update)
    } catch {
      return ws.close(1007, 'Not a Yjs update')
    }
    // ponytail: the whole state on every edit; fine for KB-sized plans, batch with an alarm if writes add up
    await this.ctx.storage.put('doc', Y.encodeStateAsUpdate(this.doc))
    ws.send(JSON.stringify({ saved: true })) // one per update, in order: the sender counts them
    const by = JSON.stringify({ by: idOf(ws) }) // so the others can show whose edit it was
    for (const peer of this.ctx.getWebSockets()) {
      if (peer !== ws) {
        peer.send(by)
        peer.send(update)
      }
    }
  }

  /** Passes someone's presence on to the others, never stored: it is only ever the latest. */
  private relayPresence(ws: WebSocket, message: string) {
    let presence: unknown
    try {
      if (message.length > MAX_PRESENCE) throw new Error()
      presence = (JSON.parse(message) as { presence?: unknown }).presence
      if (typeof presence !== 'object' || presence === null) throw new Error()
    } catch {
      return ws.close(1003, 'Expected presence')
    }
    const relayed = JSON.stringify({ id: idOf(ws), presence })
    for (const peer of this.ctx.getWebSockets()) if (peer !== ws) peer.send(relayed)
  }

  webSocketClose(ws: WebSocket) {
    this.count({ gone: idOf(ws) }, ws)
  }

  webSocketError(ws: WebSocket) {
    this.count({ gone: idOf(ws) }, ws)
  }

  /** Tells everyone how many are in the room, and who came or went. */
  private count(change: { joined: string } | { gone: string }, leaving?: WebSocket) {
    const here = this.ctx.getWebSockets().filter((p) => p !== leaving)
    const message = JSON.stringify({ peers: here.length, ...change })
    for (const peer of here) peer.send(message)
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    const key = DEFAULT_DATA.exec(pathname)?.[1]
    if (key) {
      const value = await env.DEFAULT_DATA?.get(key, 'stream')
      if (!value) return new Response('Not found', { status: 404 })
      const meta = key === 'meta.json'
      return new Response(value, {
        headers: {
          'content-type': meta
            ? 'application/json'
            : key.startsWith('art')
              ? 'image/png'
              : 'application/octet-stream',
          // a part is asked for with when it was published (?v=), so it never changes under one address
          'cache-control': meta ? 'no-cache' : 'public, max-age=31536000, immutable',
        },
      })
    }
    const room = ROOM.exec(pathname)?.[1]
    if (!room) return new Response('Not found', { status: 404 })
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request)
  },
} satisfies ExportedHandler<Env>
