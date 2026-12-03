<script lang="ts">
  import { app } from '../state.svelte'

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
      ? `● ${room.peers} here`
      : room?.status === 'connecting'
        ? 'Connecting…'
        : 'Offline',
  )

  let copied = $state(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  /** Shares the plan if it isn't yet, and puts its link on the clipboard. */
  async function copy() {
    const link = await app.sharePlan()
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      prompt('Copy the link:', link) // no clipboard access: let the user copy it by hand
      return
    }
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
    <span
      class="presence"
      class:on={room.status === 'live'}
      title="People editing this plan right now, you included"
    >
      {presence}
    </span>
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
  .presence {
    padding: 3px 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 12px;
    color: var(--muted);
  }
  .presence.on {
    border-color: var(--good);
    color: var(--good);
  }
</style>
