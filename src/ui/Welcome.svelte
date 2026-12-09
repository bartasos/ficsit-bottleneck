<script lang="ts">
  import { app } from '../state.svelte'

  const meta = $derived(app.defaultData)
  const mods = $derived(meta?.mods.filter((m) => m !== 'FactoryGame') ?? [])

  function pick(input: HTMLInputElement) {
    if (input.files?.length) app.importFolder(input.files)
    input.value = ''
  }
</script>

<div class="welcome">
  <h1>Bottleneck<span>+</span></h1>
  {#if app.plan?.room}
    <p>
      “{app.plan.name}” is a shared plan: everyone in it sees the chain with their own game data.
    </p>
  {/if}
  <p>
    The planner works from game data: items, recipes and buildings. Choose where yours comes from.
  </p>

  <div class="choices">
    <button class="choice" disabled={!meta || app.busy} onclick={() => app.useDefault()}>
      <strong>Use the default game data</strong>
      {#if meta}
        <span>
          {mods.join(', ') || 'Vanilla'}, as of {new Date(meta.publishedAt).toLocaleDateString()}.
        </span>
        <span>A {Math.ceil(meta.bytes / 1024 / 1024)} MB download, once.</span>
      {:else}
        <span>None is available right now.</span>
      {/if}
    </button>
    <label class="choice" class:disabled={app.busy}>
      <strong>Import my own game folder</strong>
      <span>For your own mods and versions, on the PC the game is on.</span>
      <span>
        In Satisfactory with KModelerExporter installed, type <code>/modeler-generate</code> in chat.
        Then pick the folder Satisfactory is installed in (Steam: Manage → Browse local files). It is
        read here in the browser: nothing is uploaded.
      </span>
      <input
        type="file"
        webkitdirectory
        hidden
        disabled={app.busy}
        onchange={(e) => pick(e.currentTarget)}
      />
    </label>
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
  .welcome {
    box-sizing: border-box;
    max-width: 760px;
    min-height: 100%;
    margin: 0 auto;
    padding: 10vh 16px 24px;
    line-height: 1.6;
  }
  h1 {
    margin: 0 0 12px;
    font-size: 28px;
  }
  h1 span {
    color: var(--accent);
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 12px;
    margin: 20px 0;
  }
  .choice {
    display: grid;
    align-content: start;
    gap: 6px;
    padding: 16px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--muted);
    text-align: left;
    cursor: pointer;
  }
  .choice:hover {
    border-color: var(--accent);
  }
  .choice:disabled,
  .choice.disabled {
    opacity: 0.5;
    cursor: default;
    border-color: var(--border);
  }
  .choice strong {
    color: var(--text);
    font-size: 16px;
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
  }
</style>
