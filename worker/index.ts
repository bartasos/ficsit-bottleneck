// The collaboration relay (docs/collaboration.md): one Durable Object per shared plan
// keeps its Yjs state and passes every edit on to everyone else in the room.
import { DurableObject } from 'cloudflare:workers'
import * as Y from 'yjs'

type Env = { ROOMS: DurableObjectNamespace<PlanRoom> }

/** A room is named by the share link's key: a random UUID. */
const ROOM = /^\/sync\/([0-9a-f-]{36})$/
/** A plan's whole history is a few KB; anything far bigger is not a plan. */
const MAX_UPDATE = 512 * 1024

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
    server.send(Y.encodeStateAsUpdate(this.doc))
    this.count()
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message === 'string' || message.byteLength > MAX_UPDATE) {
      return ws.close(1003, 'Expected a Yjs update')
    }
    const update = new Uint8Array(message)
    try {
      Y.applyUpdate(this.doc, update)
    } catch {
      return ws.close(1007, 'Not a Yjs update')
    }
    // ponytail: the whole state on every edit; fine for KB-sized plans, batch with an alarm if writes add up
    await this.ctx.storage.put('doc', Y.encodeStateAsUpdate(this.doc))
    ws.send(JSON.stringify({ saved: true })) // one per update, in order: the sender counts them
    for (const peer of this.ctx.getWebSockets()) if (peer !== ws) peer.send(update)
  }

  webSocketClose(ws: WebSocket) {
    this.count(ws)
  }

  webSocketError(ws: WebSocket) {
    this.count(ws)
  }

  /** Tells everyone how many are in the room. */
  private count(leaving?: WebSocket) {
    const here = this.ctx.getWebSockets().filter((p) => p !== leaving)
    for (const peer of here) peer.send(JSON.stringify({ peers: here.length }))
  }
}

export default {
  fetch(request, env) {
    const room = ROOM.exec(new URL(request.url).pathname)?.[1]
    if (!room) return new Response('Not found', { status: 404 })
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request)
  },
} satisfies ExportedHandler<Env>
