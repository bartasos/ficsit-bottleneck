<script lang="ts">
  import { app } from './state.svelte'
  import DataBrowser from './ui/DataBrowser.svelte'
  import Planner from './ui/Planner.svelte'
  import PlanStatus from './ui/PlanStatus.svelte'
  import { flash } from './ui/flash'

  app.init()

  let view = $state<'planner' | 'data'>('planner')

  const label = (p: { importedAt: number; mods: string[] }) => {
    const mods = p.mods.filter((m) => m !== 'FactoryGame' && m !== 'KLib')
    return `${mods.join(', ') || 'Vanilla'} · ${new Date(p.importedAt).toLocaleString()}`
  }

  function importFiles(files: FileList | null | undefined) {
    const file = files?.[0]
    if (file?.name.endsWith('.json')) app.importPlan(file)
    else if (file) app.importFile(file)
  }

  let menu = $state(false)
  let menuEl = $state<HTMLElement>()
  // every menu entry closes the menu
  const pick = (action: () => void) => () => {
    menu = false
    action()
  }
  function rename(input: HTMLInputElement) {
    const name = input.value.trim()
    if (name && name !== app.plan?.name) app.renamePlan(name)
    else input.value = app.plan?.name ?? ''
  }
  // Ctrl+Z in a text field undoes its typing, not the plan
  function undoKeys(e: KeyboardEvent) {
    const typing = (e.target as Element | null)?.closest(
      'input, textarea, select, [contenteditable]',
    )
    if (view !== 'planner' || !(e.ctrlKey || e.metaKey) || e.altKey || typing) return
    const key = e.key.toLowerCase()
    if (key === 'z' && !e.shiftKey) app.undo()
    else if (key === 'y' || key === 'z') app.redo()
    else return
    e.preventDefault()
  }

  function stopSharing() {
    if (confirm('Stop sharing? You keep your copy; the others keep theirs and stay in.')) {
      app.stopSharing()
    }
  }

  function removePlan() {
    if (confirm(`Delete the plan "${app.plan?.name}"? Export it first to keep a copy.`)) {
      app.removePlan()
    }
  }

  function remove() {
    if (app.current && confirm('Remove this game data? Import the file again to restore it.')) {
      app.remove(app.current.id)
    }
  }
</script>

<svelte:window
  onhashchange={() => app.joinLink()}
  onpointerdown={(e) => {
    if (menu && !menuEl?.contains(e.target as Node)) menu = false
  }}
  onkeydown={(e) => {
    if (e.key === 'Escape') menu = false
    undoKeys(e)
  }}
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
    {#if view === 'planner' && app.plan}
      <div class="plan">
        <input
          class="name"
          aria-label="Plan name"
          title="Click to rename"
          maxlength="80"
          size={Math.max(6, app.plan.name.length)}
          value={app.plan.name}
          onchange={(e) => rename(e.currentTarget)}
          onkeydown={(e) => {
            if (e.key === 'Escape') e.currentTarget.value = app.plan?.name ?? ''
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
          }}
          {@attach flash('name')}
        />
        <!-- always shows "Plans": picking one opens it -->
        <select
          aria-label="Open a plan"
          value=""
          onchange={(e) => {
            const id = e.currentTarget.value
            e.currentTarget.value = ''
            if (id !== app.plan?.id) app.openPlan(id)
          }}
        >
          <option value="" disabled hidden>Plans</option>
          {#each app.plans as p (p.id)}
            <option value={p.id}>
              {p.id === app.plan.id ? '✓ ' : ''}{p.name}{p.room ? ' · shared' : ''}
            </option>
          {/each}
        </select>
        <details class="menu" bind:open={menu} bind:this={menuEl}>
          <summary class="button" aria-label="Plan actions">⋯</summary>
          <div class="items">
            <button onclick={pick(() => app.newPlan())}>New plan</button>
            <button onclick={pick(() => app.copyPlan())}>Duplicate</button>
            {#if app.plan.room}
              <button onclick={pick(stopSharing)}>Stop sharing</button>
            {/if}
            <button onclick={pick(() => app.exportPlan())}>Export to file</button>
            <label class="button">
              Import from file…
              <input
                type="file"
                accept=".json"
                hidden
                onchange={(e) => {
                  menu = false
                  importFiles(e.currentTarget.files)
                  e.currentTarget.value = ''
                }}
              />
            </label>
            <button class="danger" onclick={pick(removePlan)}>Delete</button>
          </div>
        </details>
        <button
          class="icon"
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={!app.canUndo}
          onclick={() => app.undo()}
        >
          ↶
        </button>
        <button
          class="icon"
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          disabled={!app.canRedo}
          onclick={() => app.redo()}
        >
          ↷
        </button>
        <PlanStatus />
      </div>
    {/if}
    <span class="spacer"></span>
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
    {#if app.current && view === 'data'}
      {#key app.current.id}<DataBrowser data={app.current} />{/key}
    {:else if app.current && app.plan}
      {#key `${app.current.id} ${app.plan.id}`}<Planner data={app.current} plan={app.plan} />{/key}
    {:else if !app.busy}
      <div class="empty">
        {#if app.plan?.room}
          <h1>“{app.plan.name}” is a shared plan</h1>
          <p>Everyone in it sees the chain with their own game data: import yours to see it.</p>
        {:else}
          <h1>No game data yet</h1>
        {/if}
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
    margin-left: 12px;
  }
  .spacer {
    flex: 1;
  }
  /* a select is as wide as its longest option; let it give way on a narrow window */
  header select {
    min-width: 0;
    max-width: 360px;
  }
  header :is(button, .button) {
    white-space: nowrap;
  }
  /* the plan and its status stay whole; the game data picker gives way first */
  .plan {
    display: flex;
    flex-shrink: 0;
    gap: 4px;
    margin-left: 12px;
  }
  .name {
    min-width: 0;
    max-width: 280px;
    border-color: transparent;
    background: none;
    font-weight: 600;
    text-overflow: ellipsis;
  }
  .name:hover {
    border-color: var(--border);
  }
  .name:focus {
    border-color: var(--accent);
  }
  .icon {
    padding-inline: 8px;
  }
  .menu {
    position: relative;
  }
  .menu summary {
    list-style: none;
  }
  .menu summary::-webkit-details-marker {
    display: none;
  }
  .items {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 20;
    display: grid;
    min-width: 170px;
    padding: 4px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .items > :is(button, label) {
    border: none;
    background: none;
    text-align: left;
  }
  .items > :is(button, label):hover {
    background: var(--panel);
  }
  .danger {
    color: var(--danger);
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
