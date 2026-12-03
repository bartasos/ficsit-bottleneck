<script lang="ts">
  import { app } from '../state.svelte'

  type Props = { path: string | null; size?: number }
  let { path, size = 24 }: Props = $props()

  const src = $derived(path ? app.current?.iconUrls.get(path) : undefined)
</script>

{#if src}
  <img {src} alt="" width={size} height={size} loading="lazy" />
{:else}
  <span style:width="{size}px" style:height="{size}px"></span>
{/if}

<style>
  img,
  span {
    flex: none;
    object-fit: contain;
  }
  span {
    display: inline-block;
    border-radius: 4px;
    background: var(--raised);
  }
</style>
