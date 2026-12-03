<script lang="ts">
  import { COLORS } from '../core/presence'
  import { app } from '../state.svelte'
  import { copyText } from './clipboard'

  const room = $derived(app.room)
  const at = $derived(app.savedAt ? ` · ${new Date(app.savedAt).toLocaleTimeString()}` : '')
  const saved = $derived.by(() => {
    if (app.saveFailed) return { text: 'Not saved', tone: 'bad', title: 'Saving failed' }
    if (room?.pending) return { text: 'Syncing…', tone: '', title: 'Sending to the others' }
    if (app.saving) return { text: 'Saving…', tone: '', title: 'Saving in this browser' }
    if (room?.waiting) {
      const title = 'Saved in this browser; the others get your changes once the connection is back'
      return { text: 'Not synced', tone: 'warn', title }
    }
    const where = room ? 'in this browser and for everyone in the room' : 'in this browser'
    return { text: '✓ Saved', tone: '', title: `Saved ${where}${at}` }
  })
  const presence = $derived(
    room?.status === 'live'
      ? `${room.peers} here`
      : room?.status === 'connecting'
        ? 'Connecting…'
        : 'Offline',
  )
  const everyone = $derived(room ? [{ ...app.me, id: 'me' }, ...room.others] : [])
  // someone on an older version of the app says nothing about who they are
  const unnamed = $derived(room ? Math.max(0, room.peers - 1 - room.others.length) : 0)

  function rename(input: HTMLInputElement) {
    const name = input.value.trim().slice(0, 40)
    if (name) app.setMe({ ...app.me, name })
    else input.value = app.me.name
  }

  let copied = $state(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  /** Shares the plan if it isn't yet, and puts its link on the clipboard. */
  async function copy() {
    const link = await app.sharePlan()
    if (!link || !(await copyText(link, 'link'))) return
    copied = true
    clearTimeout(timer)
    timer = setTimeout(() => (copied = false), 1500)
  }
</script>

<div class="status">
  <!-- keyed on the save time, so every save flashes the label -->
  {#key app.savedAt}
    <span class="saved {saved.tone}" title={saved.title}>{saved.text}</span>
  {/key}
  {#if room}
    <!-- the list opens on hover, and stays open while you edit your name in it -->
    <div class="people" role="group" aria-label="People in this plan">
      <button class="presence" class:on={room.status === 'live'}>
        {#if room.status === 'live'}
          {#each everyone as p (p.id)}<span class="dot" style:--who="var(--person-{p.color})"
            ></span>{/each}
        {/if}
        {presence}
      </button>
      <div class="list">
        <label class="person">
          <span class="dot" style:--who="var(--person-{app.me.color})"></span>
          <input
            value={app.me.name}
            maxlength="40"
            aria-label="Your name"
            onchange={(e) => rename(e.currentTarget)}
            onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <span class="muted">you</span>
        </label>
        <div class="swatches" role="radiogroup" aria-label="Your colour">
          {#each Array.from({ length: COLORS }, (_, c) => c) as c (c)}
            <button
              class="swatch"
              class:on={c === app.me.color}
              style:--who="var(--person-{c})"
              role="radio"
              aria-checked={c === app.me.color}
              aria-label="Colour {c + 1}"
              onclick={() => app.setMe({ ...app.me, color: c })}
            ></button>
          {/each}
        </div>
        <!-- aria-disabled, not disabled: not every browser shows a disabled button's tooltip -->
        {#each room.others as p (p.id)}
          <button
            class="person other"
            aria-disabled={!p.cursor}
            title={p.cursor
              ? `Show where ${p.name} is pointing`
              : `${p.name}'s pointer is not on a canvas`}
            onclick={() => p.cursor && app.jumpTo(p.cursor)}
          >
            <span class="dot" style:--who="var(--person-{p.color})"></span>{p.name}
          </button>
        {/each}
        {#if unnamed}
          <div class="person muted">{unnamed} more, on an older version of the app</div>
        {/if}
        {#if room.status !== 'live'}
          <div class="person muted">Others show up once the connection is back.</div>
        {/if}
      </div>
    </div>
    <button onclick={copy} title="Anyone with the link can edit this plan with you">
      {copied ? 'Copied ✓' : 'Copy link'}
    </button>
  {:else}
    <button onclick={copy} title="Copies a link: whoever opens it edits this plan with you, live">
      Share
    </button>
  {/if}
</div>

<style>
  .status {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: 6px;
    white-space: nowrap;
  }
  .saved {
    font-size: 12px;
    color: var(--muted);
    animation: flash 1.2s ease-out;
  }
  .saved.warn {
    color: var(--accent);
  }
  .saved.bad {
    color: var(--danger);
  }
  @keyframes flash {
    from {
      color: var(--good);
    }
  }
  .people {
    position: relative;
  }
  .presence {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 3px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: none;
    font-size: 12px;
    color: var(--muted);
  }
  .presence.on {
    border-color: var(--good);
    color: var(--good);
  }
  .presence .dot:last-of-type {
    margin-right: 3px;
  }
  .dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--who);
  }
  /* padding instead of a gap, so the pointer can cross to the list without closing it */
  .list {
    position: absolute;
    top: 100%;
    right: 0;
    z-index: 30;
    display: none;
    gap: 6px;
    min-width: 220px;
    margin-top: 4px;
    padding: 8px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .list::before {
    content: '';
    position: absolute;
    inset: -6px 0 auto;
    height: 6px;
  }
  .people:hover .list,
  .people:focus-within .list {
    display: grid;
  }
  .person {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
  }
  .person input {
    flex: 1;
    min-width: 0;
  }
  .other {
    margin: 0 -4px;
    padding: 3px 4px;
    border-color: transparent;
    background: none;
    text-align: left;
  }
  .other:hover {
    border-color: var(--border);
  }
  .other[aria-disabled='true'] {
    cursor: default;
    border-color: transparent;
    color: var(--muted);
  }
  .swatches {
    display: flex;
    gap: 6px;
    padding: 0 0 6px 17px;
    border-bottom: 1px solid var(--border);
  }
  .swatch {
    width: 16px;
    height: 16px;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 50%;
    background: var(--who);
  }
  .swatch.on {
    border-color: var(--text);
  }
  .muted {
    color: var(--muted);
  }
</style>
