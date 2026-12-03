<script lang="ts">
  import { app } from './state.svelte'
  import DataBrowser from './ui/DataBrowser.svelte'
  import Planner from './ui/Planner.svelte'

  app.init()

  let view = $state<'planner' | 'data'>('planner')

  const label = (p: { importedAt: number; mods: string[] }) => {
    const mods = p.mods.filter((m) => m !== 'FactoryGame' && m !== 'KLib')
    return `${mods.join(', ') || 'Vanilla'} · ${new Date(p.importedAt).toLocaleString()}`
  }

  function importFiles(files: FileList | null | undefined) {
    const file = files?.[0]
    if (file) app.importFile(file)
  }

  function remove() {
    if (app.current && confirm('Remove this game data? Import the file again to restore it.')) {
      app.remove(app.current.id)
    }
  }
</script>

<svelte:window
  ondragover={(e) => e.preventDefault()}
  ondrop={(e) => {
    e.preventDefault()
    importFiles(e.dataTransfer?.files)
  }}
/>

<div class="app">
  <header>
    <strong class="brand">Bottleneck<span>+</span></strong>
    <nav>
      <button class:active={view === 'planner'} onclick={() => (view = 'planner')}>Planner</button>
      <button class:active={view === 'data'} onclick={() => (view = 'data')}>Game data</button>
    </nav>
    {#if app.packs.length}
      <select
        aria-label="Game data"
        value={app.current?.id}
        onchange={(e) => app.select(e.currentTarget.value)}
      >
        {#each app.packs as p (p.id)}<option value={p.id}>{label(p)}</option>{/each}
      </select>
      <button onclick={remove} disabled={!app.current}>Remove</button>
    {/if}
    <label class="button primary">
      {app.busy ? 'Importing…' : 'Import .kdata'}
      <input
        type="file"
        accept=".kdata"
        hidden
        disabled={app.busy}
        onchange={(e) => {
          importFiles(e.currentTarget.files)
          e.currentTarget.value = ''
        }}
      />
    </label>
  </header>

  {#if app.error}
    <div class="banner error">
      <pre>{app.error}</pre>
      <button onclick={() => (app.error = null)}>Dismiss</button>
    </div>
  {/if}
  {#if app.warnings.length}
    <details class="banner">
      <summary>{app.warnings.length} import warnings</summary>
      <ul>
        {#each app.warnings as w, i (i)}<li>{w}</li>{/each}
      </ul>
    </details>
  {/if}

  <main>
    {#if app.current}
      {#key app.current.id}
        {#if view === 'planner'}<Planner data={app.current} />{:else}<DataBrowser
            data={app.current}
          />{/if}
      {/key}
    {:else if !app.busy}
      <div class="empty">
        <h1>No game data yet</h1>
        <p>
          In Satisfactory with KModelerExporter installed, type <code>/modeler-generate</code> in chat.
        </p>
        <p>
          Then import <code>ProductionModeler.kdata</code> from
          <code>&lt;game folder&gt;/FactoryGame/KMods/ModelerExport/</code>, or drop it here.
        </p>
      </div>
    {/if}
  </main>
</div>

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
  }
  .brand {
    font-size: 16px;
  }
  nav {
    display: flex;
    gap: 4px;
    margin-right: auto;
    margin-left: 12px;
  }
  nav .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .brand span {
    color: var(--accent);
  }
  .banner {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 14px;
    border-bottom: 1px solid var(--border);
    background: var(--raised);
  }
  details.banner {
    display: block;
  }
  .error pre {
    flex: 1;
    margin: 0;
    color: var(--danger);
    white-space: pre-wrap;
    font: inherit;
  }
  main {
    flex: 1;
    min-height: 0;
  }
  .empty {
    max-width: 560px;
    margin: 12vh auto;
    color: var(--muted);
    line-height: 1.6;
  }
  .empty h1 {
    color: var(--text);
    font-size: 20px;
  }
</style>
