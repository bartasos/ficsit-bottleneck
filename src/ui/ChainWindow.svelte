<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { ChainGraph } from '../core/graph'
  import type { Module } from '../core/modules'
  import type { PackIndex } from '../core/pack'
  import { getChain, type Win } from './chain-context'
  import ChainFlow from './ChainFlow.svelte'

  type Props = {
    win: Win
    graph: ChainGraph
    index: PackIndex
    modules: Module[]
    /** The window's name for screen readers. */
    label: string
    /** The title bar, left of the close button. */
    title: Snippet
  }
  let { win, graph, index, modules, label, title }: Props = $props()

  const chain = getChain()
  const MIN = { width: 360, height: 240 }

  // follows the stored box; a drag moves it here and stores it when let go
  let box = $derived({ x: win.x, y: win.y, width: win.width, height: win.height })
  let grab: { x: number; y: number; from: typeof box; resize: boolean } | null = null

  function down(e: PointerEvent, resize: boolean) {
    if (e.button !== 0 || (e.target as Element).closest('button, input')) return
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    grab = { x: e.clientX, y: e.clientY, from: { ...box }, resize }
  }
  function move(e: PointerEvent) {
    if (!grab) return
    const { from: f, resize } = grab
    const dx = e.clientX - grab.x
    const dy = e.clientY - grab.y
    box = resize
      ? {
          ...f,
          width: Math.max(MIN.width, f.width + dx),
          height: Math.max(MIN.height, f.height + dy),
        }
      : { ...f, x: Math.max(0, f.x + dx), y: Math.max(0, f.y + dy) }
  }
  function up() {
    if (grab) chain.actions.place(win.id, box)
    grab = null
  }

  // a new set of recipes is fitted to the window again
  const structure = $derived(graph.nodes.map((n) => n.id).join('|'))
</script>

<section
  class="window"
  aria-label={label}
  style:left="{box.x}px"
  style:top="{box.y}px"
  style:width="{box.width}px"
  style:height="{box.height}px"
  style:z-index={10 + win.z}
  onpointerdowncapture={() => chain.actions.raise(win.id)}
>
  <header
    role="toolbar"
    tabindex="-1"
    onpointerdown={(e) => down(e, false)}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
  >
    {@render title()}
    <button
      class="close"
      title="Close"
      aria-label="Close"
      onclick={() => chain.actions.toggle(win.id)}
    >
      ✕
    </button>
  </header>
  <div class="body">
    {#key structure}<ChainFlow {graph} {index} {modules} canvas={win.id} />{/key}
  </div>
  <span
    class="resize"
    aria-hidden="true"
    onpointerdown={(e) => down(e, true)}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
  ></span>
</section>

<style>
  .window {
    position: absolute;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--panel);
    border: 1px solid color-mix(in srgb, var(--accent) 55%, var(--border));
    border-radius: 10px;
    box-shadow: 0 12px 40px rgb(0 0 0 / 0.5);
  }
  header {
    height: 40px;
    flex: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 8px 0 14px;
    border-bottom: 1px solid var(--border);
    cursor: move;
    user-select: none;
  }
  header :global(strong) {
    min-width: 0;
    display: flex;
    color: var(--accent);
  }
  header :global(.muted) {
    flex: none;
    color: var(--muted);
    font-size: 12px;
  }
  .close {
    margin-left: auto;
    padding: 2px 8px;
  }
  .body {
    flex: 1;
    min-height: 0;
  }
  .resize {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 16px;
    height: 16px;
    cursor: nwse-resize;
    background: linear-gradient(135deg, transparent 50%, var(--muted) 50% 60%, transparent 60%);
  }
</style>
