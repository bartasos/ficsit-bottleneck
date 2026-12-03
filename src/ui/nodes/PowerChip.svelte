<script lang="ts">
  import { power } from '../format'

  /** Net power: drawn minus generated. Below zero it is a surplus, shown in green. */
  type Props = { mw: number }
  let { mw }: Props = $props()
</script>

{#if Math.abs(mw) >= 0.005}
  <span class="chip power" class:surplus={mw < 0} title={mw < 0 ? 'Power to spare' : 'Power drawn'}>
    ϟ {mw < 0 ? '+' : ''}{power(Math.abs(mw))}
  </span>
{/if}

<style>
  /* outranks the card's .chip.power */
  .chip.power.surplus {
    border-color: color-mix(in srgb, var(--good) 50%, transparent);
    color: var(--good);
  }
</style>
