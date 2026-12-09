<script lang="ts">
  import { fly } from 'svelte/transition'
  import { app } from '../state.svelte'

  const meta = $derived(app.defaultData)
  const mods = $derived(meta?.mods.filter((m) => m !== 'FactoryGame') ?? [])
  let folder = $state<HTMLInputElement>()

  const COLS = 6
  const ROWS = 4
  /** How often one icon of the backdrop gives way to another. */
  const SWAP_MS = 1800
  const random = (below: number) => Math.floor(Math.random() * below)

  /** Icon `n` of the default game data somewhere in a cell of the backdrop, a little off. */
  const place = (cell: number, n: number, wait: number) => ({
    n,
    left: ((cell % COLS) + Math.random() * 0.6) * (100 / COLS),
    top: (Math.floor(cell / COLS) + Math.random() * 0.6) * (100 / ROWS),
    size: 4.5 + Math.random() * 4.5,
    turn: Math.random() * 24 - 12,
    wait,
  })

  /** The backdrop: other icons on every visit, one to a cell, one of them swapped every while. */
  let art = $state.raw<ReturnType<typeof place>[]>([])
  $effect(() => {
    const count = meta?.art ?? 0
    const all = Array.from({ length: count }, (_, n) => n)
    art = Array.from({ length: Math.min(COLS * ROWS, count) }, (_, cell) =>
      place(cell, all.splice(random(all.length), 1)[0] ?? 0, Math.random() * 600),
    )
    if (!all.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => {
      const cell = random(art.length)
      const shown = new Set(art.map((a) => a.n))
      let n = random(count)
      while (shown.has(n)) n = random(count)
      art = art.map((a, i) => (i === cell ? place(cell, n, 0) : a))
    }, SWAP_MS)
    return () => clearInterval(timer)
  })

  function pick(input: HTMLInputElement) {
    if (input.files?.length) app.importFolder(input.files)
    input.value = ''
  }
</script>

<div class="art" aria-hidden="true">
  <div class="sheet">
    {#each art as a (a.n)}
      <img
        src="/default-data/art.{a.n}?v={encodeURIComponent(meta?.id ?? '')}"
        alt=""
        style="left: {a.left}%; top: {a.top}%; width: {a.size}%; --turn: {a.turn}deg; --wait: {a.wait}ms"
        onload={(e) => e.currentTarget.classList.add('in')}
        out:fly={{ y: 80, duration: 900 }}
      />
    {/each}
  </div>
</div>
<div class="welcome">
  <h1>Bottleneck<span>+</span></h1>
  <p class="lead">
    Plan your Satisfactory factory: pick what to make, and see every building, belt and bottleneck
    on the way there.
  </p>
  {#if app.plan?.room}
    <p class="shared">
      “{app.plan.name}” is a shared plan: everyone in it sees the chain with their own game data.
    </p>
  {/if}
  <p class="ask">First, where should the game data come from?</p>

  <div class="choices">
    <button class="choice primary" disabled={!meta || app.busy} onclick={() => app.useDefault()}>
      <span class="tag">Quickest · works on a phone</span>
      <strong>Use the default game data</strong>
      {#if meta}
        <span>
          {mods.join(', ') || 'Vanilla'}, as of {new Date(meta.publishedAt).toLocaleDateString()}.
        </span>
        <span>A {Math.ceil(meta.bytes / 1024 / 1024)} MB download, once.</span>
      {:else}
        <span>None is available right now.</span>
      {/if}
      <span class="go">Start planning →</span>
    </button>
    <button class="choice" disabled={app.busy} onclick={() => folder?.click()}>
      <span class="tag">Your own mods and versions</span>
      <strong>Import my own game folder</strong>
      <span>
        On the PC the game is on: in Satisfactory with KModelerExporter installed, type
        <code>/modeler-generate</code> in chat, then pick the folder Satisfactory is installed in (Steam:
        Manage → Browse local files).
      </span>
      <span>It is read here in the browser: nothing is uploaded.</span>
      <span class="go">Choose the folder…</span>
    </button>
    <input
      bind:this={folder}
      type="file"
      webkitdirectory
      hidden
      onchange={(e) => pick(e.currentTarget)}
    />
  </div>

  {#if app.busy}
    <p role="status">Getting the game data…</p>
  {:else if app.error}
    <pre class="error">{app.error}</pre>
  {/if}
  <p class="muted">
    The game data stays in this browser, so you choose only once; you can switch later under Import.
    A <code>ProductionModeler.kdata</code> dropped here works too, without the buildings' ports.
  </p>
</div>

<style>
  .art {
    position: fixed;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  /* One sheet of fixed shape that covers the window, as a background image would: resizing
     the window scales or crops the icons together, and none moves against another. */
  .sheet {
    position: absolute;
    top: 50%;
    left: 50%;
    width: max(100vw, 150vh);
    aspect-ratio: 3 / 2;
    transform: translate(-50%, -50%);
  }
  .art img {
    position: absolute;
    opacity: 0;
    filter: grayscale(0.4);
    transform: translateY(-80px) rotate(var(--turn));
  }
  /* each icon falls into place once it has loaded */
  .art img:global(.in) {
    animation: drop 900ms var(--wait) cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
  }
  @keyframes drop {
    to {
      opacity: 0.1;
      transform: rotate(var(--turn));
    }
  }
  .welcome {
    position: relative;
    box-sizing: border-box;
    max-width: 820px;
    min-height: 100%;
    margin: 0 auto;
    padding: 12vh 16px 24px;
    line-height: 1.6;
    text-align: center;
    background: radial-gradient(
      ellipse 48% 320px at 50% 0,
      color-mix(in srgb, var(--accent) 14%, transparent),
      transparent
    );
  }
  h1 {
    margin: 0 0 8px;
    font-size: clamp(36px, 8vw, 56px);
    line-height: 1.1;
    letter-spacing: -0.02em;
  }
  h1 span {
    color: var(--accent);
  }
  .lead {
    max-width: 520px;
    margin: 0 auto;
    font-size: 17px;
  }
  .shared {
    color: var(--muted);
  }
  .ask {
    margin: 36px 0 0;
    color: var(--muted);
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 16px;
    margin: 12px 0 24px;
  }
  .choice {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 20px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) * 2);
    box-shadow: 0 2px 0 var(--border);
    color: var(--muted);
    font: inherit;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
    transition:
      transform 120ms,
      border-color 120ms,
      box-shadow 120ms;
  }
  .choice.primary {
    border-color: var(--accent);
    box-shadow: 0 2px 0 var(--accent);
  }
  .choice:hover:enabled,
  .choice:focus-visible {
    transform: translateY(-2px);
    border-color: var(--accent);
    box-shadow:
      0 4px 0 var(--accent),
      0 12px 32px color-mix(in srgb, var(--accent) 18%, transparent);
  }
  .choice:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .choice:active:enabled {
    transform: translateY(1px);
    box-shadow: 0 1px 0 var(--accent);
  }
  .choice:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .tag {
    color: var(--accent);
    font-size: 12px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .choice strong {
    color: var(--text);
    font-size: 19px;
  }
  .choice code {
    white-space: nowrap;
  }
  .go {
    align-self: stretch;
    margin-top: auto;
    padding: 10px 14px;
    border: 1px solid var(--accent);
    border-radius: var(--radius);
    color: var(--accent);
    font-weight: 600;
    text-align: center;
  }
  .choice > :nth-last-child(2) {
    margin-bottom: 10px;
  }
  .primary .go {
    background: var(--accent);
    color: var(--accent-text);
  }
  .muted {
    color: var(--muted);
    font-size: 13px;
  }
  .error {
    margin: 0;
    color: var(--danger);
    white-space: pre-wrap;
    font: inherit;
    text-align: left;
  }
  @media (prefers-reduced-motion: reduce) {
    .choice {
      transition: none;
    }
    .art img:global(.in) {
      animation-duration: 1ms;
      animation-delay: 0s;
    }
  }
</style>
