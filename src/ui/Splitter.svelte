<script lang="ts">
  type Props = {
    /** Which side of the splitter the panel is on. */
    side: 'left' | 'right'
    width: number
    collapsed: boolean
    min: number
    max: number
  }
  let { side, width = $bindable(), collapsed = $bindable(), min, max }: Props = $props()

  let drag: { x: number; width: number } | null = null
  const resize = (to: number) => (width = Math.round(Math.min(max, Math.max(min, to))))
  // dragging toward the panel shrinks it
  const sign = $derived(side === 'left' ? 1 : -1)
  const hide = $derived(side === 'left' ? '‹' : '›')
  const show = $derived(side === 'left' ? '›' : '‹')
</script>

<div class="splitter {side}" class:collapsed>
  {#if !collapsed}
    <!-- a focusable separator is the ARIA window splitter pattern; Svelte's check doesn't know it -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      class="bar"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panel"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabindex="0"
      onpointerdown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag = { x: e.clientX, width }
      }}
      onpointermove={(e) => {
        if (drag) resize(drag.width + sign * (e.clientX - drag.x))
      }}
      onpointerup={() => (drag = null)}
      onpointercancel={() => (drag = null)}
      onkeydown={(e) => {
        if (e.key === 'ArrowLeft') resize(width - sign * 20)
        if (e.key === 'ArrowRight') resize(width + sign * 20)
      }}
    ></div>
  {/if}
  <button
    class="toggle"
    aria-label={collapsed ? 'Show panel' : 'Hide panel'}
    onclick={() => (collapsed = !collapsed)}
  >
    {collapsed ? show : hide}
  </button>
</div>

<style>
  .splitter {
    position: relative;
    background: var(--border);
    z-index: 6;
  }
  .bar {
    position: absolute;
    inset: 0 -3px;
    cursor: col-resize;
  }
  .bar:hover,
  .bar:focus-visible {
    background: var(--accent);
    outline: none;
  }
  .toggle {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 16px;
    height: 40px;
    padding: 0;
    line-height: 1;
  }
  /* a hidden panel's button sits on the canvas side, fully on screen */
  .collapsed.left .toggle {
    left: 0;
    transform: translateY(-50%);
  }
  .collapsed.right .toggle {
    left: auto;
    right: 0;
    transform: translateY(-50%);
  }
</style>
