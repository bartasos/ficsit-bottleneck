<script lang="ts">
  import { app } from '../state.svelte'

  const data = $derived(app.current)
  const machines = $derived(data?.pack.machines ?? [])
  const portsRead = $derived(machines.some((m) => m.ports))
  const withPorts = $derived(machines.filter((m) => m.ports?.length).length)
  const withFootprints = $derived(machines.filter((m) => m.footprint).length)
  const count = $derived(data ? data.warnings.export.length + data.warnings.folder.length : 0)
  const offer = $derived(app.defaultData)
  /** This is the default game data, and a newer one was published since. */
  const newer = $derived(!!offer && !!data?.publishedAt && offer.publishedAt > data.publishedAt)
  const missing = $derived(
    !portsRead
      ? 'No ports'
      : count
        ? `${count} warning${count > 1 ? 's' : ''}`
        : newer
          ? 'Newer default'
          : '',
  )
  const day = (at: number) => new Date(at).toLocaleDateString()
  const mods = $derived(data?.pack.mods.filter((m) => m !== 'FactoryGame') ?? [])

  function pick(input: HTMLInputElement) {
    if (input.files?.length) app.importFolder(input.files)
    input.value = ''
  }
</script>

{#snippet importButton()}
  <label class="button" title="The folder Satisfactory is installed in">
    {app.busy ? 'Importing…' : 'Import game folder…'}
    <input
      type="file"
      webkitdirectory
      hidden
      disabled={app.busy}
      onchange={(e) => pick(e.currentTarget)}
    />
  </label>
{/snippet}

{#snippet list(items: string[])}
  {#if items.length}
    <ul>
      {#each items as w, i (i)}<li>{w}</li>{/each}
    </ul>
  {/if}
{/snippet}

{#if data}
  <!-- opens on hover or keyboard focus, like the people list -->
  <div class="pin" role="group" aria-label="Imported game data">
    <button class:warn={missing}>
      {#if app.busy}
        Importing…
      {:else if missing}
        Import · {missing}
      {:else}
        Import <span class="tick" aria-label="complete">✓</span>
      {/if}
    </button>
    <div class="panel">
      <h4>Game data</h4>
      <p>
        {data.pack.items.length} items · {data.pack.recipes.length} recipes · {machines.length} buildings
      </p>
      <p class="muted">
        {#if data.publishedAt}
          The default game data, as of {day(data.publishedAt)}
        {:else}
          Imported {new Date(data.importedAt).toLocaleString()}
        {/if}
        · {mods.join(', ') || 'vanilla'}
      </p>
      <p>{withFootprints} of {machines.length} buildings have footprints</p>
      {@render list(data.warnings.export)}
      <h4>Building ports</h4>
      {#if portsRead}
        <p>{withPorts} of {machines.length} buildings have belt or pipe ports</p>
      {:else}
        <p class="warn">Not read: import the game folder to add them.</p>
      {/if}
      {@render list(data.warnings.folder)}
      <div class="again">
        <p class="muted">
          Again after a new export (<code>/modeler-generate</code> in game chat), or from another install:
          the folder Satisfactory is installed in (Steam: Manage → Browse local files). It replaces this
          game data; nothing is uploaded.
        </p>
        {@render importButton()}
        {#if offer && (newer || !data.publishedAt)}
          <p class="muted">
            {#if newer}
              A newer default game data was published {day(offer.publishedAt)}.
            {:else}
              Or the default game data, as of {day(offer.publishedAt)}, in place of yours.
            {/if}
          </p>
          <button disabled={app.busy} onclick={() => app.useDefault()}>
            {newer ? 'Update the default game data' : 'Use the default game data'}
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .pin {
    position: relative;
  }
  .pin > button {
    padding: 3px 10px;
    border-radius: 999px;
    background: none;
    font-size: 12px;
    white-space: nowrap;
  }
  .tick {
    color: var(--good);
  }
  .warn {
    color: var(--accent);
  }
  .pin > button.warn {
    border-color: var(--accent);
  }
  .button {
    white-space: nowrap;
  }
  /* padding instead of a gap, so the pointer can cross to the panel without closing it */
  .panel {
    position: absolute;
    top: 100%;
    right: 0;
    z-index: 30;
    display: none;
    gap: 4px;
    width: 360px;
    margin-top: 4px;
    padding: 10px 12px;
    background: var(--raised);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    font-size: 13px;
  }
  .panel::before {
    content: '';
    position: absolute;
    inset: -6px 0 auto;
    height: 6px;
  }
  .pin:hover .panel,
  .pin:focus-within .panel {
    display: grid;
  }
  h4 {
    margin: 6px 0 0;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  h4:first-child {
    margin-top: 0;
  }
  p,
  ul {
    margin: 0;
  }
  ul {
    padding-left: 18px;
    color: var(--accent);
  }
  .muted {
    color: var(--muted);
  }
  .again {
    display: grid;
    justify-items: start;
    gap: 8px;
    margin-top: 6px;
    padding-top: 8px;
    border-top: 1px solid var(--border);
    font-size: 12px;
  }
</style>
