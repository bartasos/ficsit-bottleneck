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

| Shared: one key each in a Yjs map                                                                                                                                                                                                   | Kept per browser                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `name`, `resources`, `targets`, `tier`, `research`, `researched`, `alternates`, `rates`, `clock`, `locked`, `clocks`, `sloops`, `limits`, `counts`, `embeds`, `modules`, `hand`, `floor`, `built`, `design`, `oneFloor`, `madeWith` | Open windows, zoom, game data stamp, room key, packs, your name |

- Each key holds a plain JSON value. Edits to different keys merge; for two
  edits to the same key at the same moment the last write wins (two people
  adding a product in the same instant: one list wins).
- A [hand-drawn chain](planner.md#hand-drawn-chains) is one key, `hand`:
  its nodes (with their positions) and links. Two people changing the
  drawing at the same moment, even different nodes, keep one of the two
  edits. Its recipe settings travel in `rates`, `clocks` and the rest,
  under node ids, and the plans its nodes use as buildings in `embeds`.
  An app from before plans could be drawn (2026-12-25) refuses a drawing
  that holds one, as not valid.
- The parts moved by hand on the [floor plan](floor-plan.md#moving-parts-by-hand)
  are one key too, `floor`: two people moving rows at the same moment
  keep one of the two moves. So are the build list's ticks, `built`;
  someone on an older version of the app sends none, read as nothing
  ticked.
- The [alternate recipes](planner.md#input-and-output) a plan may use
  are one key, `alternates`. Someone on a version of the app from before
  it drops the key and plans with every alternate when research is on.
  The research done is one key too, `researched`, and the same holds:
  an older app plans with all research when any is done.
- **Undo** takes back only this browser's edits, key by key: a key
  someone else has changed since keeps their value (`undoOf` in
  `src/core/plans.ts`). Their changes never enter this browser's undo.
- What comes from the others is checked with Valibot (`readShared` in
  `src/core/plans.ts`) before it touches the plan; an invalid change is
  left out, with an error. Plans used as buildings travel whole in
  `embeds`, as copies, each with the number of copies fixed by hand: the
  others need none of your saved plans. The check refuses copies nested
  more than 4 deep or more than 32 in all.
- `madeWith` is the sharer's game data: its mod list and a hash of every
  recipe's rates and buildings. Whoever's hash differs sees "Other game
  data" with the mods only one side has.

Selection and the pointer are shown to the others live
([Who is here](#who-is-here)), but never stored.

## Who is here

Presence is what each person shows the others while connected: a name, a
signature colour, the pointer and the selection (`src/core/presence.ts`).
It goes through the relay as text and is never stored.

- **Name and colour** are this browser's, kept in `localStorage`
  (`bottleneck.me`): "Pioneer 123" and a random colour of 8 at first,
  changed in the people list of the top bar ([ui.md](ui.md#plans)).
- **Pointer and selection** are in a canvas's own coordinates and name the
  canvas (`chain`, or a module's id for its window), so they land on the
  same node whatever each person's zoom. The pointer is sent at most every
  80 ms; a canvas shows only the pointers and selections on it.
- **Jumping to someone:** clicking their row in the people list centres
  your view on their pointer once, at your zoom; it does not follow them.
  A pointer in a module's window you don't have open opens that window,
  centred on it instead of fitted to view. The request is held in
  `app.jump` and the canvas it names takes it (`ChainFlow.svelte`); with
  no canvas showing (table view) it is dropped.
- **Who changed what:** the relay names the sender before each update it
  passes on, so the app knows whose colour to flash the changed fields in
  (`changedKeys` in `src/core/plans.ts`).
- A client sends its presence when it connects, when it changes, and again
  whenever someone joins, so the newcomer learns who is there.
- What comes from the others is checked (`readPresence`); a presence that
  doesn't fit is left out. Someone on an older version of the app sends
  none and is counted, not named.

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
3. On every join and leave the room sends `{"peers": n, "joined": id}` or
   `{"peers": n, "gone": id}` as text. The id is the connection's, random,
   made by the room.
4. Before each update it passes on, the room sends `{"by": id}`: whose it
   is.
5. A text message `{"presence": {…}}` from a client goes to everyone else
   as `{"id": id, "presence": {…}}`. Anything else sent as text closes the
   connection.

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
  and refuses updates over 512 KB, presence over 32 KB.
- Presence is not checked by the room: anyone with the link can claim any
  name or colour.

## Local development

`pnpm dev:relay` builds the app and runs the Worker with `wrangler dev` on
port 8787; `pnpm dev` proxies `/sync` there, so sharing works at
`http://localhost:5173`. Local rooms live in `.wrangler/`, which git
ignores.
