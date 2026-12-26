<script lang="ts">
  import type { Highs } from 'highs'
  import { untrack } from 'svelte'
  import { moved, resultDeltas, type Delta, type Shot } from '../core/diff'
  import { chainGraph, embedAt, handGraph, layoutGraph, moduleGraph } from '../core/graph'
  import {
    balanceHand,
    canvasId,
    copyOf,
    freeze,
    handId,
    linkId,
    nextId,
    pasteInto,
    removeFrom,
    settingsWithout,
    type HandChain,
    type HandNode,
  } from '../core/hand'
  import { chosenOf, researchedOf, withAlternates } from '../core/alternates'
  import { assign, autoModules, inGraph, type Module } from '../core/modules'
  import type { Flow, Recipe } from '../core/pack'
  import {
    importanceOf,
    merge,
    planChain,
    routeWeightsOf,
    type Embed,
    type Importance,
    type Plan,
    type RecipeRun,
    type RouteWeights,
    type Target,
  } from '../core/planner'
  import {
    changes,
    madeWith,
    outdated,
    progressOf,
    same,
    stampOf,
    withEmbed,
    withEmbeds,
    type PlanDoc,
    type Progress,
  } from '../core/plans'
  import { totals } from '../core/totals'
  import { loadSolver } from '../solver'
  import {
    app,
    rememberProgress,
    storedProgress,
    windowsKey,
    type LoadedPack,
  } from '../state.svelte'
  import { loadPlan } from '../storage'
  import AlternatesPicker from './AlternatesPicker.svelte'
  import ResearchPicker from './ResearchPicker.svelte'
  import { size, type ChainActions, type Win } from './chain-context'
  import ChainCanvas from './ChainCanvas.svelte'
  import CompareRecipes from './CompareRecipes.svelte'
  import { flash } from './flash'
  import FloorPlan from './FloorPlan.svelte'
  import { copyText } from './clipboard'
  import {
    copies,
    copyCount,
    percent,
    power,
    rate,
    shoppingList,
    unlockLabel,
    wholeCopies,
  } from './format'
  import Icon from './Icon.svelte'
  import ItemPicker from './ItemPicker.svelte'
  import RecipeSettings from './RecipeSettings.svelte'
  import Splitter from './Splitter.svelte'

  type Props = { data: LoadedPack; plan: PlanDoc }
  let { data, plan }: Props = $props()

  function stored<T>(key: string, fallback: T): T {
    try {
      return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? '{}') }
    } catch {
      return fallback // corrupt: start over
    }
  }

  const input = $derived(plan.input)

  const panels = $state(
    stored('bottleneck.panels', { left: 350, right: 280, leftHidden: false, rightHidden: false }),
  )
  $effect(() => localStorage.setItem('bottleneck.panels', JSON.stringify(panels)))
  const columns = $derived(
    `${panels.leftHidden ? 0 : panels.left}px 1px minmax(0, 1fr) 1px ${panels.rightHidden ? 0 : panels.right}px`,
  )

  let highs = $state.raw<Highs | null>(null)
  let solverError = $state<string | null>(null)
  loadSolver().then(
    (h) => (highs = h),
    (e: unknown) => (solverError = `The solver failed to load: ${e}`),
  )

  const items = $derived([...data.pack.items].sort((a, b) => a.name.localeCompare(b.name)))
  const item = (id: string) => data.index.items.get(id)
  const known = (f: { itemId: string }) => data.index.items.has(f.itemId)

  // a chain drawn by hand is balanced as drawn; otherwise the solver builds it
  const result = $derived.by(() => {
    if (!highs) return null
    const plain = $state.snapshot(input)
    const chain = plan.hand ? $state.snapshot(plan.hand) : null
    try {
      if (chain) {
        const balanced = balanceHand(highs, data.pack, chain, plain)
        return { plan: balanced as Plan, hand: { chain, plan: balanced } }
      }
      const targets = plain.targets.filter(known)
      if (targets.length === 0) return null
      const resources = plain.resources.filter(known)
      return { plan: planChain(highs, data.pack, { ...plain, resources, targets }) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  })

  // the planner remounts per plan and per game data, so this is "since the plan was last open"
  // svelte-ignore state_referenced_locally
  let stale = $state(changes(plan.stamp, data.pack))
  const flagged = $derived(new Set(stale.changed))
  const missing = $derived(
    plan.hand
      ? (result?.hand?.plan.lost ?? 0)
      : [...input.resources, ...input.targets].filter((f) => f.itemId && !known(f)).length,
  )
  // the stamp follows the chain until changes are acknowledged
  const fresh = $derived(result?.plan ? stampOf(result.plan, data.pack) : null)
  $effect(() => {
    if (fresh && !stale.changed.length && !stale.gone.length) plan.stamp = fresh
  })
  $effect(() => {
    void app.save($state.snapshot(plan))
  })

  // a shared plan made from other game data can give someone else a different chain
  const differs = $derived.by(() => {
    const theirs = app.room?.madeWith
    if (!theirs) return null
    const mine = madeWith(data.pack)
    if (mine.hash === theirs.hash) return null
    return {
      theirs: theirs.mods.filter((m) => !mine.mods.includes(m)),
      mine: mine.mods.filter((m) => !theirs.mods.includes(m)),
    }
  })

  // svelte-ignore state_referenced_locally
  const view = $state(stored(windowsKey(plan.id), { windows: [] as Win[] }))
  $effect(() => localStorage.setItem(windowsKey(plan.id), JSON.stringify(view)))

  const full = $derived(
    result?.plan && !result.hand ? chainGraph(result.plan, data.pack, input.tier) : null,
  )
  const modules = $derived.by(() => {
    if (!full) return []
    if (plan.modules) return inGraph(plan.modules, full)
    return autoModules(full, (id) => item(id)?.name ?? id)
  })
  const graph = $derived(
    result?.hand
      ? handGraph(result.hand.plan, result.hand.chain, data.pack, input.tier)
      : result?.plan
        ? chainGraph(result.plan, data.pack, input.tier, modules)
        : null,
  )
  const inner = (id: string) => {
    const module = modules.find((m) => m.id === id)
    return module && result?.plan ? moduleGraph(result.plan, data.pack, input.tier, module) : null
  }
  const embedded = (id: string) => {
    const run = result?.plan ? embedAt(result.plan, id) : undefined
    return run ? { run, graph: chainGraph(run.plan, data.pack, run.embed.input.tier) } : null
  }
  // a new set of recipes gets a fresh canvas, fitted to view; rates and grouping keep the
  // viewport, and so does every change to a chain drawn by hand
  const structure = $derived(result?.hand ? 'hand' : full?.nodes.map((n) => n.id).join('|'))

  // any change to the modules makes the grouping hand-made from then on
  const edit = (change: (ms: Module[]) => Module[]) =>
    (plan.modules = change($state.snapshot(modules)))
  const win = (id: string) => view.windows.find((w) => w.id === id)
  const top = () => Math.max(0, ...view.windows.map((w) => w.z))
  const close = (id: string) => (view.windows = view.windows.filter((w) => w.id !== id))
  const without = <T,>(map: Record<string, T> | undefined, id: string) =>
    Object.fromEntries(Object.entries(map ?? {}).filter(([k]) => k !== id))
  // the item whose recipes are compared, from what the chain makes of it now (else 60/min)
  let comparing = $state<string | null>(null)
  const making = (itemId: string) =>
    (result?.plan?.runs ?? []).reduce(
      (s, r) =>
        s + (r.recipe.outputs.find((f) => f.itemId === itemId)?.ratePerMin ?? 0) * r.machines,
      0,
    ) || 60
  // the progress last set in any plan, which new plans start from
  let mine = $state(storedProgress())
  /** Changes the plan's progress and keeps it as the user's own. */
  function setProgress(change: Partial<Progress>) {
    // a plan saved before research and alternates were chosen keeps the ones it had
    const now = { researched: researchedOf(input), alternates: chosenOf(input), ...change }
    Object.assign(input, now)
    // for versions of the app that know only the one switch
    input.research = now.researched === 'all' || now.researched.length > 0
    rememberProgress(input)
    mine = storedProgress()
  }

  let readingSave = $state(false)
  let saveNote = $state<{ text: string; more?: string; error?: boolean } | null>(null)
  /** Sets the progress to what a save has unlocked. */
  async function fromSave(file: File) {
    readingSave = true
    saveNote = null
    try {
      const { progressFromSave, readSave } = await import('../core/import/save')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const { progress, notYet } = progressFromSave(readSave(bytes), data.pack)
      setProgress(progress)
      saveNote = {
        text:
          `Tier ${progress.tier}, research and alternates set from ${file.name}.` +
          (notYet.length
            ? ` ${notYet.length} recipes your save doesn't have yet count as unlocked too: a plan takes whole tiers.`
            : ''),
        more: notYet.map((r) => r.name).join(', '),
      }
    } catch (e) {
      saveNote = { text: e instanceof Error ? e.message : String(e), error: true }
    } finally {
      readingSave = false
    }
  }

  /** Locks a recipe for its main output, alone, and ticks it if an alternate. */
  function useRecipe(recipe: Recipe) {
    if (recipe.alternate) {
      setProgress({ alternates: withAlternates(input, data.pack, [recipe.id], true) })
    }
    const main = recipe.outputs[0]?.itemId
    const others = (input.locked ?? []).filter(
      (id) => data.pack.recipes.find((r) => r.id === id)?.outputs[0]?.itemId !== main,
    )
    input.locked = [...others, recipe.id]
  }
  // the recipe whose settings are open; they stay open while the chain is solved again
  let inspected = $state<string | null>(null)
  // while the solve fails, the last solved run: the setting that broke it can be changed back
  let kept: RecipeRun | undefined
  const focus = $derived.by(() => {
    if (!result?.error) kept = result?.plan?.runs.find((r) => r.key === inspected)
    return kept?.key === inspected ? kept : undefined
  })

  const message = (e: unknown) => (e instanceof Error ? e.message : String(e))
  /**
   * The chain drawn by hand, as plain data. A solved chain is frozen into one first (one
   * edit with what is done next), a plan without a chain starts an empty one.
   */
  function drawn(): HandChain | null {
    if (plan.hand) return $state.snapshot(plan.hand)
    if (!highs || result?.error) {
      app.error = 'The chain has to solve before it can be drawn by hand'
      return null
    }
    try {
      const frozen = full
        ? freeze(full, layoutGraph(full, size), $state.snapshot(input))
        : { hand: { nodes: [], links: [] } }
      if ('settings' in frozen) Object.assign(input, frozen.settings)
      plan.hand = frozen.hand
      return frozen.hand
    } catch (e) {
      app.error = message(e)
      return null
    }
  }
  /** Changes the chain drawn by hand, if there is one. */
  function redraw(change: (hand: HandChain) => HandChain) {
    if (plan.hand) plan.hand = change($state.snapshot(plan.hand))
  }
  /** Draws a saved plan as a building; one used here already goes in as the copy this plan has. */
  async function addPlan(planId: string, at: { x: number; y: number }) {
    try {
      const has = input.embeds?.some((e) => e.planId === planId)
      const doc = has ? null : await loadPlan(planId)
      if (!has && !doc) return
      // before the chain is frozen: a plan that can't be used changes nothing
      const embeds = doc ? withEmbed($state.snapshot(plan), doc) : null
      const hand = drawn()
      if (!hand) return
      if (embeds) input.embeds = embeds
      const node: HandNode = {
        id: nextId(hand),
        x: Math.round(at.x),
        y: Math.round(at.y),
        kind: 'plan',
        planId,
      }
      plan.hand = { ...hand, nodes: [...hand.nodes, node] }
    } catch (e) {
      app.error = message(e)
    }
  }
  // pasting the same nodes again moves each copy a little further
  let pastes = 0
  const actions: ChainActions = {
    rate: (id, rate) => (input.rates = { ...input.rates, [id]: rate }),
    sloops: (id, n) =>
      (input.sloops = n ? { ...input.sloops, [id]: n } : without(input.sloops, id)),
    compare: (itemId) => (comparing = itemId),
    lock: (id, on) => {
      const rest = (input.locked ?? []).filter((x) => x !== id)
      input.locked = on ? [...rest, id] : rest
    },
    clock: (id, c) =>
      (input.clocks = c === null ? without(input.clocks, id) : { ...input.clocks, [id]: c }),
    limit: (id, l) => (input.limits = l ? { ...input.limits, [id]: l } : without(input.limits, id)),
    count: (id, n) =>
      (input.counts = n === null ? without(input.counts, id) : { ...input.counts, [id]: n }),
    copies: (key, count) => {
      const set = <T extends { copies?: number }>({ copies: _, ...rest }: T) =>
        count === null ? rest : { ...rest, copies: count }
      if (plan.hand)
        return redraw((hand) => ({
          ...hand,
          nodes: hand.nodes.map((n) => (n.id === key && n.kind === 'plan' ? set(n) : n)),
        }))
      input.embeds = $state.snapshot(input.embeds ?? []).map((e) => (e.planId === key ? set(e) : e))
    },
    inspect: (id) => (inspected = id),
    toggle: (id) => {
      if (win(id)) return close(id)
      const n = view.windows.length % 8 // a new window cascades from the top left
      view.windows.push({
        id,
        x: 24 + 28 * n,
        y: 56 + 28 * n,
        width: 760,
        height: 480,
        z: top() + 1,
      })
    },
    rename: (id, name) => edit((ms) => ms.map((m) => (m.id === id ? { ...m, name } : m))),
    dissolve: (id) => {
      close(id)
      edit((ms) => ms.filter((m) => m.id !== id))
    },
    assign: (nodeIds, target) =>
      edit((ms) => {
        const into =
          target === 'new'
            ? { id: `group:${Date.now()}`, name: `Group ${ms.length + 1}`, nodeIds: [] }
            : (ms.find((m) => m.id === target) ?? null)
        return assign(ms, nodeIds, into)
      }),
    place: (id, box) => {
      const w = win(id)
      if (w) Object.assign(w, box)
    },
    raise: (id) => {
      const w = win(id)
      if (w && w.z < top()) w.z = top() + 1
    },
    closeAll: () => (view.windows = []),
    reset: () => (plan.modules = null),
    draw: () => void drawn(),
    undraw: () => {
      if (!plan.hand) return
      Object.assign(
        input,
        settingsWithout(
          $state.snapshot(input),
          plan.hand.nodes.map((n) => n.id),
        ),
      )
      plan.hand = null
      inspected = null
    },
    add: (kind, ref, at) => {
      if (kind === 'plan') return void addPlan(ref, at)
      const hand = drawn()
      if (!hand) return
      const place = { id: nextId(hand), x: Math.round(at.x), y: Math.round(at.y) }
      const node =
        kind === 'recipe' ? { ...place, kind, recipeId: ref } : { ...place, kind, itemId: ref }
      plan.hand = { ...hand, nodes: [...hand.nodes, node] }
    },
    connect: (from, to, itemId) =>
      redraw((hand) => {
        const link = { from: handId(from), to: handId(to), itemId }
        const known = hand.links.some((l) => linkId(l) === linkId(link))
        return link.from === link.to || known ? hand : { ...hand, links: [...hand.links, link] }
      }),
    remove: (nodeIds, linkIds) => {
      if (!plan.hand) return
      const out = removeFrom(
        $state.snapshot(plan.hand),
        $state.snapshot(input),
        nodeIds.map(handId),
        linkIds,
      )
      Object.assign(input, out.settings)
      plan.hand = out.hand
    },
    move: (moved) => {
      const at = new Map(moved.map(([id, p]) => [handId(id), p]))
      redraw((hand) => ({
        ...hand,
        nodes: hand.nodes.map((n) => {
          const p = at.get(n.id)
          return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n
        }),
      }))
    },
    copy: (nodeIds) => {
      if (!plan.hand || !nodeIds.length) return
      app.clip = copyOf($state.snapshot(plan.hand), $state.snapshot(input), nodeIds.map(handId))
      pastes = 0
    },
    paste: () => {
      const clip = app.clip
      if (!clip) return []
      let embeds: Embed[]
      try {
        embeds = withEmbeds($state.snapshot(plan), clip.embeds)
      } catch (e) {
        app.error = message(e)
        return []
      }
      const hand = drawn()
      if (!hand) return []
      input.embeds = embeds
      const out = pasteInto(hand, $state.snapshot(input), clip, 40 * ++pastes)
      Object.assign(input, out.settings)
      plan.hand = out.hand
      return out.hand.nodes.filter((n) => out.ids.includes(n.id)).map(canvasId)
    },
    target: (nodeId, rate) =>
      redraw((hand) => ({
        ...hand,
        nodes: hand.nodes.map((n) => {
          if (n.id !== handId(nodeId) || n.kind === 'recipe' || n.kind === 'plan') return n
          const { ratePerMin: _, ...rest } = n
          return rate === null ? rest : { ...rest, ratePerMin: rate }
        }),
      })),
  }
  let mode = $state<'graph' | 'table' | 'floor'>('graph')

  const building = (run: RecipeRun) =>
    data.index.machines.get(run.recipe.machineIds[0] ?? '')?.name ?? '?'
  const runs = $derived(
    [...(result?.plan?.runs ?? [])].sort(
      (a, b) =>
        building(a).localeCompare(building(b)) || a.recipe.name.localeCompare(b.recipe.name),
    ),
  )
  const sum = $derived(result?.plan ? totals(result.plan, data.pack, input) : null)
  const short = $derived(merge([...(result?.hand?.plan.short.values() ?? [])].flat()))

  // The result before the last change that moved it (or the pinned one), to show what a
  // change did. An effect, not a derived: it needs the value the result had before.
  let shown: Shot | null = null
  let before = $state.raw<Shot | null>(null)
  let pinned = $state(false)
  $effect(() => {
    const now = result?.plan && sum ? { plan: result.plan, sum } : null
    if (!now) return
    untrack(() => {
      if (shown && !pinned && resultDeltas(now, shown).any) before = shown
      shown = now
    })
  })
  const versus = $derived(
    before && result?.plan && sum ? resultDeltas({ plan: result.plan, sum }, before) : null,
  )
  const signed = (diff: number, text: (n: number) => string) =>
    `${diff > 0 ? '+' : '−'}${text(Math.abs(diff))}`
  const machine = (id: string) => data.index.machines.get(id)
  const available = $derived(new Map(input.resources.map((r) => [r.itemId, r.ratePerMin] as const)))

  let copied = $state(false)
  let copiedTimer: ReturnType<typeof setTimeout> | undefined
  async function copyList() {
    if (!result?.plan || !sum) return
    const text = shoppingList(plan.name, result.plan, sum, item, (id) => machine(id)?.name ?? '?')
    if (!(await copyText(text, 'list'))) return
    copied = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied = false), 1500)
  }

  function setKind(i: number, kind: string) {
    const itemId = input.targets[i]?.itemId ?? ''
    input.targets[i] =
      kind === 'fixed'
        ? { itemId, kind: 'fixed', ratePerMin: 10 }
        : { itemId, kind: 'share', share: 1, priority: 1 }
  }
  const addTarget = () =>
    input.targets.push({ itemId: '', kind: 'share', share: 1, priority: 1 } satisfies Target)

  // items whose importance is set, and those that are not normal unset (Water)
  const weighed = $derived(
    items.filter(
      (i) => input.importance?.[i.id] !== undefined || importanceOf(input, i.id) !== 'normal',
    ),
  )
  const setImportance = (id: string, level: Importance | null) =>
    (input.importance =
      level === null ? without(input.importance, id) : { ...input.importance, [id]: level })

  // One setting per material: an amount (a resource: all the chain may take) or an importance.
  type Mode = Importance | 'limit'
  const limitOf = (id: string) => input.resources.find((r) => r.itemId === id)
  const materials = $derived(
    [...new Set([...input.resources.map((r) => r.itemId), ...weighed.map((i) => i.id)])]
      .filter(Boolean)
      .map((id) => item(id) ?? { id, name: id, icon: null }),
  )
  /** What the chain takes of an item from outside now, rounded up: where a new limit starts. */
  const taken = (id: string) =>
    Math.ceil(
      [...(result?.plan?.supply ?? []), ...(result?.plan?.used ?? [])]
        .filter((f) => f.itemId === id)
        .reduce((sum, f) => sum + f.ratePerMin, 0) * 100,
    ) / 100
  function setMode(id: string, mode: Mode) {
    if (mode !== 'limit') {
      input.resources = input.resources.filter((r) => r.itemId !== id)
      return setImportance(id, mode)
    }
    if (!limitOf(id)) input.resources.push({ itemId: id, ratePerMin: taken(id) })
    setImportance(id, null)
  }
  function dropMaterial(id: string) {
    input.resources = input.resources.filter((r) => r.itemId !== id)
    setImportance(id, null)
  }

  const WEIGHTS: [keyof RouteWeights, string, string][] = [
    [
      'materials',
      'Materials',
      'One item per minute of raw material to supply, times its importance',
    ],
    [
      'buildings',
      'Buildings',
      'One building with one input and one output; others by their ports: an Air Collector half, a four-input Manufacturer 2.5',
    ],
    ['power', 'Power', 'One MW drawn, at 100 % clock'],
    ['byproducts', 'Byproducts', 'One item per minute left over'],
  ]
  const setWeight = (key: keyof RouteWeights, value: number) =>
    (input.weights = value >= 0 ? { ...input.weights, [key]: value } : without(input.weights, key))

  // the saved plans the embedded ones were copied from, as they are in this browser now
  let sources = $state.raw(new Map<string, PlanDoc>())
  $effect(() => {
    const ids = (input.embeds ?? []).map((e) => e.planId)
    void Promise.all(ids.map((id) => loadPlan(id))).then(
      (docs) => (sources = new Map(docs.flatMap((d) => (d ? [[d.id, d] as const] : [])))),
    )
  })
  const others = $derived(
    app.plans.filter((p) => p.id !== plan.id && !input.embeds?.some((e) => e.planId === p.id)),
  )
  const copiesOf = (planId: string) =>
    (result?.plan?.embeds ?? []).reduce((n, r) => n + (r.embed.planId === planId ? r.copies : 0), 0)
  /** Takes an embedded plan out, with its windows, and its cards out of a chain drawn by hand. */
  function dropEmbed(planId: string) {
    const cards = plan.hand
      ? plan.hand.nodes.filter((n) => n.kind === 'plan' && n.planId === planId).map(canvasId)
      : [`plan:${planId}`]
    view.windows = view.windows.filter((w) => !cards.includes(w.id.split('>')[0] ?? ''))
    input.embeds = (input.embeds ?? []).filter((e) => e.planId !== planId)
    if (plan.hand && cards.length) actions.remove(cards, [])
  }
  /** Copies the saved plan `id` into this one, or again over its old copy. */
  async function embed(id: string) {
    try {
      const doc = await loadPlan(id)
      if (doc) input.embeds = withEmbed($state.snapshot(plan), doc)
    } catch (e) {
      app.error = e instanceof Error ? e.message : String(e)
    }
  }
</script>

{#snippet number(value: number, set: (v: number) => void, label: string)}
  <input
    class="number"
    type="number"
    min="0"
    step="any"
    aria-label={label}
    {value}
    onchange={(e) => set(e.currentTarget.valueAsNumber)}
  />
{/snippet}

{#snippet amount(id: string)}
  <select
    aria-label="How much of it"
    title="At most: all the chain may take, per minute. Plentiful: never counts, the chain spends it freely. Scarce: counts five times. Never: not supplied at all."
    value={limitOf(id) ? 'limit' : importanceOf(input, id)}
    onchange={(e) => setMode(id, e.currentTarget.value as Mode)}
  >
    <option value="limit">At most</option>
    <option value="plentiful">Plentiful</option>
    <option value="normal">Normal</option>
    <option value="scarce">Scarce</option>
    <option value="never">Never</option>
  </select>
{/snippet}

<!-- what a change did to a value: green when it went the way `up` says is good -->
{#snippet change(d: { now: number; was: number }, up: boolean, text: (n: number) => string)}
  {#if moved(d)}
    <span class="delta" class:good={d.now > d.was === up} class:error={d.now > d.was !== up}>
      {d.was ? signed(d.now - d.was, text) : 'new'}
    </span>
  {/if}
{/snippet}

{#snippet flowTable(
  title: string,
  flows: Flow[],
  accent = false,
  weigh = false,
  was: Delta<Flow>[] | null = null,
  up = false,
)}
  {@const rows = was ?? flows.map((row) => ({ row, now: row.ratePerMin, was: row.ratePerMin }))}
  {#if rows.length}
    <h3>{title}</h3>
    <table>
      <tbody>
        {#each rows as d (d.row.itemId)}
          {@const f = d.row}
          {@const it = item(f.itemId)}
          <tr class:gone={!d.now}>
            <td class="name">
              <Icon path={it?.icon ?? null} size={20} />
              <span>
                {it?.name ?? f.itemId}
                {#if weigh}{@render amount(f.itemId)}{/if}
              </span>
            </td>
            <td class="num" class:accent>
              {rate(d.now || d.was, it?.form)}
              {#if d.now && available.has(f.itemId) && title === 'Resources used'}
                <span class="delta muted">of {rate(available.get(f.itemId) ?? 0, it?.form)}</span>
              {/if}
              {#if d.now}{@render change(d, up, (n) => rate(n, it?.form))}{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
{/snippet}

{#snippet flowList(flows: Flow[], machines: number)}
  {#each flows as f (f.itemId)}
    {@const it = item(f.itemId)}
    <div class="flow">
      <Icon path={it?.icon ?? null} size={16} />
      {it?.name ?? f.itemId}
      <span class="accent">{rate(f.ratePerMin * machines, it?.form)}</span>
    </div>
  {/each}
{/snippet}

<div class="planner" style:grid-template-columns={columns}>
  <aside class="left" inert={panels.leftHidden}>
    <section {@attach flash('progress')}>
      <h3>Progress</h3>
      <div class="row">
        <select
          aria-label="Unlocked tier"
          value={input.tier}
          onchange={(e) => setProgress({ tier: Number(e.currentTarget.value) })}
        >
          {#each Array.from({ length: 11 }, (_, t) => t) as t (t)}
            <option value={t}>Tier {t}</option>
          {/each}
        </select>
        {#if mine && !same(progressOf(input), mine)}
          <button
            title="Set this plan's tier, research and alternates to the ones you last set in any plan"
            onclick={() => setProgress(mine ?? {})}
          >
            Use my progress
          </button>
        {/if}
        <label
          class="button"
          title="Set the tier, research and alternates to what a save has unlocked. Saves are in %LOCALAPPDATA%\FactoryGame\Saved\SaveGames. The file is read in the browser, not uploaded."
        >
          {readingSave ? 'Reading…' : 'From save…'}
          <input
            type="file"
            accept=".sav"
            hidden
            disabled={readingSave}
            onchange={(e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) fromSave(file)
            }}
          />
        </label>
      </div>
      {#if saveNote}
        <p class="hint" class:error={saveNote.error} title={saveNote.more} role="status">
          {saveNote.text}
        </p>
      {/if}
      <div class="row">
        <select
          aria-label="Overclock"
          title="Buildings run up to this clock; above 100 % takes a power shard per 50 %"
          value={input.clock ?? 1}
          onchange={(e) => (input.clock = Number(e.currentTarget.value))}
        >
          {#each [1, 1.5, 2, 2.5] as c (c)}
            <option value={c}>{c === 1 ? 'No overclock' : `Overclock to ${percent(c)}`}</option>
          {/each}
        </select>
      </div>
      <ResearchPicker {data} {input} onchange={(researched) => setProgress({ researched })} />
      <AlternatesPicker {data} {input} onchange={(alternates) => setProgress({ alternates })} />
    </section>

    {#if plan.hand}
      <section>
        <h3>Drawn by hand</h3>
        <p class="hint">
          The chain's nodes and links are yours: add, copy and delete them on the canvas, and drag
          from an output to an input of the same item to link them. The solver only balances the
          flows. Products and resources are the chain's own nodes.
        </p>
        <button
          title="Throw the hand-drawn chain away: the solver builds it from products and resources again"
          onclick={actions.undraw}
        >
          Back to the solved chain
        </button>
      </section>
    {:else}
      <section {@attach flash('resources')} {@attach flash('importance')}>
        <h3>Materials</h3>
        {#each materials as m (m.id)}
          {@const limit = limitOf(m.id)}
          <div class="row" {@attach limit && flash(`resources:${input.resources.indexOf(limit)}`)}>
            <span class="grow" title={m.name}><Icon path={m.icon} size={16} /> {m.name}</span>
            {@render amount(m.id)}
            {#if limit}
              {@render number(
                limit.ratePerMin,
                (v) => (limit.ratePerMin = v),
                'At most, per minute',
              )}
            {/if}
            <button
              class="remove"
              aria-label="Remove"
              title="Back to what it is unset"
              disabled={!limit && input.importance?.[m.id] === undefined}
              onclick={() => dropMaterial(m.id)}
            >
              ×
            </button>
          </div>
        {/each}
        <ItemPicker
          {items}
          value=""
          placeholder="Add a material…"
          onpick={(id) => materials.some((m) => m.id === id) || setMode(id, 'limit')}
        />
        <p class="hint">
          What the chain may take of an item from outside. At most: all you have of it, per minute;
          the plan fails if it needs more, and 0 keeps the item out. Plentiful never counts: the
          chain spends it to save the rest and to make more. Scarce counts five times. Never is not
          supplied at all. Also set under To supply.
        </p>
      </section>

      <section {@attach flash('targets')}>
        <h3>Products you want</h3>
        {#each input.targets as t, i (i)}
          <div class="target" {@attach flash(`targets:${i}`)}>
            <div class="row">
              <ItemPicker {items} value={t.itemId} onpick={(id) => (t.itemId = id)} />
              <button
                class="remove"
                title="Every recipe for this product side by side, each as a whole chain"
                disabled={!known(t)}
                onclick={() => (comparing = t.itemId)}
              >
                Compare
              </button>
              <button class="remove" aria-label="Remove" onclick={() => input.targets.splice(i, 1)}>
                ×
              </button>
            </div>
            <div class="row">
              <select
                aria-label="Amount"
                value={t.kind}
                onchange={(e) => setKind(i, e.currentTarget.value)}
              >
                <option value="share">Share</option>
                <option value="fixed">Fixed rate</option>
              </select>
              {#if t.kind === 'fixed'}
                {@render number(t.ratePerMin, (v) => (t.ratePerMin = v), 'Rate per minute')}
                <span class="muted">/min</span>
              {:else}
                {@render number(t.share, (v) => (t.share = v), 'Share')}
                <span class="muted">priority</span>
                {@render number(t.priority, (v) => (t.priority = v), 'Priority')}
              {/if}
            </div>
          </div>
        {/each}
        <button onclick={addTarget}>Add product</button>
        <p class="hint">
          Fixed rates are met exactly. Shares split what your At most materials allow; priority 1 is
          served first.
        </p>
      </section>

      <section {@attach flash('weights')}>
        <h3>Weights</h3>
        {#each WEIGHTS as [key, label, title] (key)}
          <label class="row" {title}>
            <span class="grow">{label}</span>
            {@render number(routeWeightsOf(input)[key], (v) => setWeight(key, v), label)}
          </label>
        {/each}
        <p class="hint">
          What a unit of each costs; the chain with the lowest sum is planned. Buildings at 3: a
          route may take 3 more materials per minute to save a building. Empty: back to the default.
        </p>
      </section>
    {/if}

    {#if !plan.hand || input.embeds?.length}
      <section {@attach flash('embeds')}>
        <h3>Plans as buildings</h3>
        {#each input.embeds ?? [] as e (e.planId)}
          {@const used = copiesOf(e.planId)}
          {@const source = sources.get(e.planId)}
          <div class="row" {@attach flash(`node:plan:${e.planId}`)}>
            <span class="grow" title={e.name}>{e.name}</span>
            {#if !plan.hand}
              <input
                class="number"
                type="number"
                min="1"
                step="1"
                aria-label="Copies of {e.name}"
                title="Run exactly this many copies; empty: as many as the chain needs"
                placeholder={used ? copyCount(used) : ''}
                value={e.copies ?? ''}
                onchange={(ev) => actions.copies(e.planId, wholeCopies(ev.currentTarget))}
              />
            {/if}
            {#if result?.plan}
              <span class="muted">
                {!used ? 'not used' : plan.hand ? copies(used) : 'copies'}
              </span>
            {/if}
            {#if source && outdated(e, source)}
              <button
                title="Update from {source.name}: take that plan as it is now"
                onclick={() => embed(e.planId)}
              >
                Update
              </button>
            {/if}
            <button class="remove" aria-label="Remove" onclick={() => dropEmbed(e.planId)}>
              ×
            </button>
          </div>
        {/each}
        {#if others.length && !plan.hand}
          <select
            aria-label="Use a plan as a building"
            value=""
            onchange={(e) => {
              const id = e.currentTarget.value
              e.currentTarget.value = ''
              void embed(id)
            }}
          >
            <option value="" disabled hidden>Add a plan…</option>
            {#each others as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
          </select>
        {/if}
        <p class="hint">
          {#if plan.hand}
            Add a plan with the toolbar's Plan. Removing one here deletes its cards. A copy goes in:
            later changes to that plan come with Update.
          {:else}
            The chain uses as many copies of a plan as it needs, each one built as that plan is. A
            copy goes in: later changes to that plan come with Update. Type a number to run exactly
            that many copies: what they make too much of is left over, and recipes make what is
            missing.
          {/if}
        </p>
      </section>
    {/if}
  </aside>
  <Splitter
    side="left"
    bind:width={panels.left}
    bind:collapsed={panels.leftHidden}
    min={300}
    max={640}
  />

  <section class="results">
    {#if solverError}
      <p class="message error">{solverError}</p>
    {:else if !highs}
      <p class="message muted">Loading the solver…</p>
    {:else if !result}
      <p class="message muted">
        Add a product to make, or
        <button onclick={actions.draw}>draw a chain by hand</button>
      </p>
    {:else if result.error}
      <p class="message error">{result.error}</p>
    {:else if graph}
      <div class="view">
        <button class:active={mode === 'graph'} onclick={() => (mode = 'graph')}>Graph</button>
        <button class:active={mode === 'table'} onclick={() => (mode = 'table')}>Table</button>
        <button class:active={mode === 'floor'} onclick={() => (mode = 'floor')}>Floor plan</button>
      </div>
      {#if mode === 'graph'}
        {#key structure}
          <ChainCanvas
            {graph}
            index={data.index}
            {modules}
            windows={view.windows}
            {inner}
            {embedded}
            custom={!!plan.modules}
            changed={flagged}
            {actions}
            {input}
            hand={!!result.hand}
          />
        {/key}
      {:else if mode === 'floor'}
        <FloorPlan
          graph={full ?? graph}
          {data}
          tier={input.tier}
          floor={plan.floor ?? null}
          onmove={(floor) => (plan.floor = floor)}
          built={plan.built ?? []}
          onbuilt={(built) => (plan.built = built)}
          design={plan.design ?? null}
          ondesign={(design) => (plan.design = design)}
          oneFloor={plan.oneFloor ?? false}
          ononefloor={(oneFloor) => (plan.oneFloor = oneFloor)}
        />
      {:else}
        <div class="table">
          <table>
            <thead>
              <tr>
                <th>Recipe</th><th>Building</th><th class="num">Machines</th><th>In</th><th>Out</th>
              </tr>
            </thead>
            <tbody>
              {#each runs as run (run.key)}
                <tr>
                  <td>{run.recipe.name}</td>
                  <td class="muted">{building(run)}</td>
                  <td class="num">{run.build.count} × {percent(run.build.clock)}</td>
                  <td>{@render flowList(run.recipe.inputs, run.machines)}</td>
                  <td>{@render flowList(run.recipe.outputs, run.machines)}</td>
                </tr>
              {/each}
              {#each result.plan?.embeds ?? [] as e (e.key)}
                <tr>
                  <td>{e.embed.name}</td>
                  <td class="muted">Plan</td>
                  <td class="num">{copies(e.copies)}</td>
                  <td>{@render flowList(e.inputs, e.copies)}</td>
                  <td>{@render flowList(e.outputs, e.copies)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  </section>

  <Splitter
    side="right"
    bind:width={panels.right}
    bind:collapsed={panels.rightHidden}
    min={220}
    max={560}
  />
  <aside class="right" class:hidden={panels.rightHidden} inert={panels.rightHidden}>
    {#if stale.changed.length || stale.gone.length}
      <section class="notice">
        <h3>Game data changed</h3>
        <p>
          Since this plan was last open, recipes it used changed. The chain is solved again with the
          new data.
        </p>
        {#if stale.changed.length}
          <p>
            Changed, marked on the canvas:
            {stale.changed.map((id) => data.pack.recipes.find((r) => r.id === id)?.name).join(', ')}
          </p>
        {/if}
        {#if stale.gone.length}<p>Gone: {stale.gone.join(', ')}</p>{/if}
        <button onclick={() => (stale = { changed: [], gone: [] })}>Got it</button>
      </section>
    {/if}
    {#if differs}
      <section class="notice">
        <h3>Other game data</h3>
        <p>
          This plan was shared from game data that differs from yours, so your chain may not match
          theirs.
        </p>
        {#if differs.theirs.length}<p>Only theirs: {differs.theirs.join(', ')}</p>{/if}
        {#if differs.mine.length}<p>Only yours: {differs.mine.join(', ')}</p>{/if}
        {#if !differs.theirs.length && !differs.mine.length}
          <p>Same mods: a version or a setting differs.</p>
        {/if}
      </section>
    {/if}
    {#if missing}
      <section class="notice">
        <p>
          {#if plan.hand}
            {missing === 1 ? '1 node is' : `${missing} nodes are`} not in this game data, so the chain
            leaves {missing === 1 ? 'it' : 'them'} out.
          {:else}
            {missing === 1 ? '1 product or resource is' : `${missing} products or resources are`}
            not in this game data, so the plan leaves {missing === 1 ? 'it' : 'them'} out.
          {/if}
        </p>
      </section>
    {/if}
    {#if result?.plan && sum}
      {@const plan = result.plan}
      <section class="versus">
        <span class="summary muted">
          {#if !versus}
            Changes show here
          {:else if !versus.any}
            {pinned ? 'Pinned: no change yet' : 'No change'}
          {:else}
            {pinned ? 'Since pinned' : 'Last change'}:
            {#if moved(versus.count)}
              {signed(versus.count.now - versus.count.was, String)} buildings
            {/if}
            {#if moved(versus.drawMW)}{signed(versus.drawMW.now - versus.drawMW.was, power)}{/if}
            {#if moved(versus.supplied)}
              {signed(versus.supplied.now - versus.supplied.was, (n) => rate(n, 'solid'))} to supply
            {/if}
          {/if}
        </span>
        <button
          class:active={pinned}
          title={pinned
            ? 'Back to showing what the last change did'
            : 'Keep this result: every change is then shown against it'}
          onclick={() => {
            pinned = !pinned
            if (pinned) before = shown
          }}
        >
          {pinned ? 'Unpin' : 'Pin'}
        </button>
        {#if versus}
          <button
            class="remove"
            aria-label="Clear"
            title="Stop showing the differences"
            onclick={() => {
              before = null
              pinned = false
            }}
          >
            ×
          </button>
        {/if}
      </section>
      <section>
        {@render flowTable('Short', short, true)}
        {@render flowTable('Products', plan.products, true, false, versus?.products, true)}
        {@render flowTable('To supply', plan.supply, true, !result.hand, versus?.supply)}
        {@render flowTable('Resources used', plan.used, false, false, versus?.used)}
        {@render flowTable('Byproducts', plan.byproducts, false, false, versus?.byproducts)}
        {@render flowTable('Sunk', result.hand?.plan.sunk ?? [])}
      </section>
      <section>
        <h3 class="with-action">
          Buildings <span class="accent">{sum.buildings.reduce((n, b) => n + b.count, 0)}</span>
          {#if versus}{@render change(versus.count, false, String)}{/if}
          <button
            title="Copies products, buildings, build cost, supply and power as text"
            onclick={copyList}
          >
            {copied ? 'Copied ✓' : 'Copy list'}
          </button>
        </h3>
        <table>
          <tbody>
            {#each versus?.buildings ?? sum.buildings.map( (row) => ({ row, now: row.count, was: row.count }) ) as d (d.row.machineId)}
              {@const m = machine(d.row.machineId)}
              <tr class:gone={!d.now}>
                <td class="name"><Icon path={m?.icon ?? null} size={20} /> {m?.name ?? '?'}</td>
                <td class="num">
                  {d.now || d.was}
                  {#if d.now}{@render change(d, false, String)}{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        <table>
          <tbody>
            <tr>
              <td>Power drawn</td>
              <td class="num">
                {power(sum.drawMW)}
                {#if versus}{@render change(versus.drawMW, false, power)}{/if}
              </td>
            </tr>
            {#if sum.madeMW}
              <tr>
                <td>Power made</td>
                <td class="num">
                  {power(sum.madeMW)}
                  {#if versus}{@render change(versus.madeMW, true, power)}{/if}
                </td>
              </tr>
              <tr>
                <td>{sum.madeMW >= sum.drawMW ? 'To spare' : 'Short'}</td>
                <td
                  class="num"
                  class:good={sum.madeMW >= sum.drawMW}
                  class:error={sum.madeMW < sum.drawMW}
                >
                  {power(Math.abs(sum.madeMW - sum.drawMW))}
                </td>
              </tr>
            {/if}
            {#if sum.shards}<tr><td>Power shards</td><td class="num">{sum.shards}</td></tr>{/if}
            {#if sum.sloops}<tr><td>Somersloops</td><td class="num">{sum.sloops}</td></tr>{/if}
          </tbody>
        </table>
      </section>
      {#if sum.cost.length || versus?.cost.length}
        <section>
          <h3>Build cost</h3>
          <table>
            <tbody>
              {#each versus?.cost ?? sum.cost.map( (row) => ({ row, now: row.amount, was: row.amount }) ) as d (d.row.itemId)}
                {@const it = item(d.row.itemId)}
                <tr class:gone={!d.now}>
                  <td class="name">
                    <Icon path={it?.icon ?? null} size={20} />
                    {it?.name ?? d.row.itemId}
                  </td>
                  <td class="num">
                    {(d.now || d.was).toLocaleString('en')}
                    {#if d.now}{@render change(d, false, (n) => n.toLocaleString('en'))}{/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </section>
      {/if}
      {#if sum.unlocks.length}
        <section>
          <h3>Unlocks</h3>
          <table>
            <tbody>
              {#each sum.unlocks as u (`${u.kind} ${u.name}`)}
                <tr><td class="muted">{unlockLabel(u)}</td><td>{u.name}</td></tr>
              {/each}
            </tbody>
          </table>
        </section>
      {/if}
    {/if}
  </aside>
  <!-- above the right panel, a gap apart; with the panel hidden, over the canvas -->
  {#if focus}
    <div
      class="settings"
      class:float={panels.rightHidden}
      style:width={panels.rightHidden ? `${panels.right}px` : undefined}
    >
      <RecipeSettings
        run={focus}
        {input}
        {data}
        {actions}
        hand={!!plan.hand}
        onclose={() => (inspected = null)}
      />
    </div>
  {/if}
</div>

{#if comparing && highs}
  <CompareRecipes
    {highs}
    {data}
    {input}
    itemId={comparing}
    ratePerMin={making(comparing)}
    onuse={useRecipe}
    onclose={() => (comparing = null)}
  />
{/if}

<style>
  /* row 1 holds only the recipe settings, over the right panel; the rest spans both rows */
  .planner {
    position: relative;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100%;
    min-height: 0;
  }
  .planner > :global(*) {
    grid-row: 1 / -1;
  }
  .left {
    grid-column: 1;
  }
  .planner > :global(.splitter.left) {
    grid-column: 2;
  }
  .results {
    grid-column: 3;
  }
  /* the right panel's own rounded border divides it from the canvas, not the splitter's line */
  .planner > :global(.splitter.right) {
    grid-column: 4;
    grid-row: 2;
    background: none;
  }
  .right {
    grid-column: 5;
    grid-row: 2;
    margin-top: 8px;
    border: 1px solid var(--border);
    border-width: 1px 0 0 1px;
    border-radius: 10px 0 0 0;
  }
  .right.hidden {
    border: none;
  }
  .settings {
    grid-column: 5;
    grid-row: 1;
    position: relative;
    z-index: 7;
  }
  .settings.float {
    position: absolute;
    top: 0;
    right: 0;
  }
  aside {
    overflow-y: auto;
    background: var(--panel);
  }
  aside section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border);
  }
  aside > section > button {
    justify-self: start;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .target {
    display: grid;
    gap: 4px;
    padding-bottom: 6px;
  }
  .number {
    width: 48px;
  }
  .remove {
    padding: 2px 8px;
  }
  .grow {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
  }
  .results {
    position: relative;
    min-width: 0;
  }
  .message {
    padding: 12px 20px;
  }
  .view {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 5;
    display: flex;
    gap: 4px;
  }
  .versus .active,
  .view .active {
    border-color: var(--accent);
    color: var(--accent);
  }
  .table {
    height: 100%;
    box-sizing: border-box;
    overflow: auto;
    padding: 48px 20px 24px;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .versus {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
  }
  .summary {
    flex: 1;
  }
  .versus button {
    padding: 2px 8px;
    font-size: 12px;
  }
  /* under the value: beside it, a row grows wider than the panel */
  .delta {
    display: block;
    font-size: 12px;
  }
  h3 .delta {
    display: inline;
    text-transform: none;
  }
  .gone {
    color: var(--muted);
    text-decoration: line-through;
  }
  .with-action {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .with-action button {
    margin-left: auto;
    padding: 2px 8px;
    font-size: 12px;
    text-transform: none;
    letter-spacing: normal;
    color: var(--text);
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  /* the line is the row's: a cell laid out as flex (.name) would draw its own, higher up */
  tr {
    border-bottom: 1px solid var(--border);
  }
  td,
  th {
    padding: 4px 8px;
    vertical-align: top;
    text-align: left;
  }
  th {
    font-weight: 600;
    color: var(--muted);
    font-size: 12px;
  }
  td.name {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }
  /* an item's importance, under its name: beside the rate the row is wider than the panel */
  td.name select {
    display: block;
    margin-top: 2px;
    padding: 1px 4px;
    font-size: 12px;
  }
  .num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .flow {
    display: flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }
  .accent {
    color: var(--accent);
  }
  .muted {
    color: var(--muted);
  }
  .error {
    color: var(--danger);
  }
  .good {
    color: var(--good);
  }
  .notice {
    border-left: 3px solid var(--accent);
  }
  .notice p {
    margin: 0;
    font-size: 13px;
  }
  .notice button {
    justify-self: start;
  }
</style>
