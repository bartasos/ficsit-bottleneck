# Collaboration

Several people edit one plan at the same time (roadmap M10): Yjs merges the
edits, a Durable Object in the app's own Cloudflare Worker relays them. No
accounts.

## Sharing

- **Share** in the top bar gives the plan a **room**, named by a random
  UUID, and copies the share link: the app's address with `#join=<room>`.
  While shared, the same button is **Copy link**. Anyone who
  has the link can edit the plan: there is no other access control, so the
  link is the secret.
- Opening a link makes a local copy of the plan (or opens the copy this
  browser already has for that room) and joins the room. The `#join=` part
  is removed from the address bar.
- Everyone keeps their copy in their own IndexedDB, so a shared plan opens
  offline; edits made offline reach the others once the connection is
  back, as long as the tab stayed open ([Limits](#limits)).
- **Stop sharing** leaves the room: the plan goes on as this browser's own,
  while the room and the others' copies stay. Delete acts on the local copy
  only, and a duplicate is never shared.

## What is shared

Only the plan's inputs travel. Each browser solves the chain itself, with
its own game data.

| Shared: one key each in a Yjs map                                                                        | Kept per browser                                                |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `name`, `resources`, `targets`, `tier`, `research`, `rates`, `clock`, `amplified`, `modules`, `madeWith` | Open windows, selection, zoom, game data stamp, room key, packs |

- Each key holds a plain JSON value. Edits to different keys merge; for two
  edits to the same key at the same moment the last write wins (two people
  adding a product in the same instant: one list wins).
- What comes from the others is checked with Valibot (`readShared` in
  `src/core/plans.ts`) before it touches the plan; an invalid change is
  left out, with an error.
- `madeWith` is the sharer's game data: its mod list and a hash of every
  recipe's rates and buildings. Whoever's hash differs sees "Other game
  data" with the mods only one side has.

## The relay

`worker/index.ts`. A request to `/sync/<room>` opens a WebSocket to that
room's Durable Object (`PlanRoom`, SQLite-backed: the only kind the free
plan offers); every other path is a static file from `dist/`.

1. On connect the room sends its whole Yjs state, and the client sends its
   own whole state back: what changed while it was away. Yjs ignores what
   it already has.
2. Every update a client sends is applied to the room's doc, stored,
   confirmed to the sender with `{"saved": true}` as text, and passed on to
   everyone else in the room.
3. On every join and leave the room sends `{"peers": n}` as text; the top
   bar shows "● n here".

The client counts its updates against the confirmations: the top bar says
"Syncing…" while any is unconfirmed, and "Not synced" when edits were made
offline or a connection dropped before confirming them; the next connection
sends the whole state, which settles both.

A client sends nothing until the room's state has arrived, so a
newcomer's blank copy never overwrites the plan; only a room that turns
out empty (just shared) gets the plan's fields from it. A client reconnects
by itself, waiting 1, 2, 4 … up to 30 seconds.

Measured on the live site: a rename reached another browser in 125 ms.
With `wrangler dev`: an edit reached another browser in 167 ms
with the chain re-solved the same on both; the bare relay passes an update
between two clients in 16 ms. A room's state survives a restart of the
relay.

## Limits

- Edits made offline are lost if the tab closes before it reconnects: the
  Yjs doc lives in memory, and at the next open the room's state wins.
- Rooms are never deleted, and a link cannot be revoked; to move on without
  it, duplicate the plan and share the copy.
- The room stores its whole state on every edit (fine at a few KB a plan)
  and refuses updates over 512 KB.

## Local development

`pnpm dev:relay` builds the app and runs the Worker with `wrangler dev` on
port 8787; `pnpm dev` proxies `/sync` there, so sharing works at
`http://localhost:5173`. Local rooms live in `.wrangler/`, which git
ignores.
