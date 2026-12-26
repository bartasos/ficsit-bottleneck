# Finished building

A finished factory building for the chain: walls, windows, roof, entrance
and grounds, another design at a click (asked for 2026-12-26). The chain is
split over several halls and storeys (`splitFactory` in
`src/core/split.ts`), or, with "One floor", stays on the
[floor plan](floor-plan.md) as it is. `designBuilding` in
`src/core/building.ts` turns either and a **seed** into pieces; `src/ui/building-scene.ts` draws them
in 3D ([ui.md](ui.md#floor-plan)).

## What holds for every design

- **No piece runs into a machine, belt or pipe** (tested over many seeds,
  on one floor and split). With "One floor" they stay where the floor plan
  puts them.
- **The same floor and seed give the same building.** The plan keeps only
  the seed (`design`) and `oneFloor`, so a design is shared and undone like any edit. A
  change to the generator changes what an old seed looks like.
- **On the game's grid:** foundations and roofs 8 × 8 m, walls 8 × 4 m,
  roofs that climb 1, 2 or 4 m per foundation. Pillars, beams, canopies,
  railings and lamps are sized by eye.

> **Partial picture:** pieces are not matched to the game's buildables yet,
> and are not in the build list. The 1, 2 and 4 m roofs are the base
> game's; which wall, window and pillar each piece would be is open.
> Trees and planting are only drawn: the game has nothing to build for
> them that was checked.

## From a seed to a style

`styleOf` in `src/core/styles.ts` picks from the seed alone, whatever the
floor: first one of six **styles**, then from that style's own lists
(`SCHOOLS`) a roof, one more for the spine, a window pattern, a palette,
the bay between piers, how many towers, stacks and trees, and so on.
"Regenerate" takes a random seed whose style and roof both differ from the
ones shown (`nextSeed`).

| Style    | Roofs                                         | Walls                                        | Entrance and towers                         |
| -------- | --------------------------------------------- | -------------------------------------------- | ------------------------------------------- |
| `works`  | Pitched, sawtooth, lantern, stepped, flat     | Brick or sheet steel, pilasters              | Canopy; cabin tower, square stacks          |
| `deco`   | Stepped, vaulted, flat                        | Fins past a stepped parapet, gilt bands      | Stepped portal; tower set back to a needle  |
| `frame`  | Flat, vaulted, lantern, butterfly             | Glass behind a steel frame with braces       | Glass porch; lift shaft, masts, ducts       |
| `raw`    | Flat, stepped, sloping one way, sawtooth      | Concrete, buttresses, top storey stands out  | Thrust-out frame; blind tower, light scoops |
| `garden` | Green: waves, vault, butterfly, one way, flat | Timber and glass, slim posts, deep eaves     | Pergola; glass-topped tower, greenhouse     |
| `gothic` | High nave over aisles, steep gables           | Stone, pinnacled buttresses, pointed windows | Gabled porch; spires                        |

A new style is a new entry in `SCHOOLS`, plus its parts in
`src/core/ornament.ts` where no other style has them, and a name in
`BuildingView.svelte`. Such parts go only outside the walls or over a flat
roof, where the floor has nothing. A wall that isn't tall or free enough
for its style's parts gets plain pilasters.

## Splitting the chain

The 2026-12-04 decision for one floor holds for the floor plan; the user
chose halls and storeys for generated buildings on 2026-12-26. A chain of
one recipe is not split. All rules are in `split.ts`:

1. **How many:** the seed picks 2 to 3 storeys (to 4 over 5 recipes, to 5
   over 60) and 2 to 5 recipes a deck, which gives the halls (10 at most).
   A **deck** is one storey of one hall.
2. **Which recipe where:** makers are listed right before what uses them,
   the list is cut into decks of about even area, then each recipe moves
   to the deck it has most connections to, where there is room. A seed
   tries this 4 times and keeps the split covering the least ground.
3. **A deck is a floor of its own:** `factoryLayout` with the deck's
   recipes, what comes in entering at the edge by the spine. What leaves
   runs back to that edge along an aisle beyond the rows.
4. **Stacking:** the decks with the tallest machines stand on the ground,
   as one tall machine makes its whole storey tall: storeys are level
   across all halls. In a storey the longest decks go to the same halls,
   so upper storeys end short of lower ones as terraces (3 foundations at
   least). A storey is as high as its tallest thing, the slab over it and
   a metre of air, in whole walls.
5. **The spine:** a hall along y with the others at right angles to it, on
   one side or both, 2 or 3 foundations apart. Halls on its left are
   turned 180°. Resources and products come and go at docks at its back
   end; the main entrance is at its front.

**Between decks,** all of an item from one deck to another runs together,
on as many belts as carry it. In the spine none can run into another:

- Each has a lane, shared only where the two don't meet; the spine is as
  wide as its lanes need.
- On each storey, belts from the halls on the left cross to their lane on
  the floor, all run along the spine 4 m up, and belts from the right
  cross 4 m higher: the game's lifts are 4 m high at least
  ([floor-plan.md](floor-plan.md#levels)).
- Lifts between storeys stand where foundations meet; belts out of the
  halls are 2 m from there at least.

The spine has a floor on a storey where belts run on it, left open where
a lift goes through.

**Each storey from above** (`Split.storeys`) has the shape of a floor plan
(`Factory`), so the Factory tab's drawing and the build list take it as it
is. All its halls and the spine are on it, in cm from one corner that all
storeys share. On top of a floor plan it has its floor (`halls`, `slabs`)
and the lifts to other storeys (`risers`). A part in a hall left of the
spine is `turned`. A belt that goes to another deck ends at an id of its
own instead of a part's; `Split.through` says what it comes from and goes
to.

With the default game data (2026-12-26, seeds 1 to 6), foundations covered,
yards not counted, against the one floor's:

| Plan, a minute                   | One floor | Split          |
| -------------------------------- | --------- | -------------- |
| 5 Reinforced Iron Plate, tier 2  | 286       | 168 to 292     |
| 5 Motor, tier 5                  | 1,696     | 822 to 1,460   |
| 5 Modular Engine, tier 6         | 3,948     | 1,593 to 3,106 |
| 5 Adaptive Control Unit, tier 10 | 5,256     | 2,189 to 3,364 |

These are from before rows got room for lifts and pipes later that day,
which makes both sides somewhat larger. Four storeys save most, two least; on the smallest plan two save nothing.
A split takes about 0.2 s for the larger ones. No belt in the spine met
another item's and no piece met a machine or belt on any of them.

## From a floor to a building

Steps 2 and 3 are for one floor; a split chain brings its halls, their
heights and floors along, and each storey's windows are composed on their
own.

1. **Solids** (`solidsOf`): every machine, belt, pipe and marker as a box
   with its height. Lifts and splitters are not drawn as such.
2. **Halls:** the floor is cut across, down the middle of channels, where
   a cut walls in the least empty floor. Each hall is the rectangle around
   what stands there and a foundation of room. Halls side by side are
   open to each other. Edges at most 2 foundations apart are lined up;
   eaves one storey apart are levelled.
3. **Heights:** at least a metre over the tallest thing, higher for a wide
   hall, the largest hall higher still.
4. **Roofs** are one cross-section, a list of slopes over the span, carried
   along the hall. Every shape is such a list, so walls that fill the
   gable ends and glass where the roof steps come from one rule (`cap`).
   What stands on a roof goes on its flat foundations without glass.
   A lower hall's roof stays under the eaves of a taller neighbour, or is
   flat.
5. **Walls:** each stretch of wall is composed on its own, symmetric about
   its middle.
6. **Doors:** the main entrance in the middle of the main hall's front (the
   spine's, when split); a gate at each dock, or on one
   floor beside each resource, supply or product box that stands at an
   outer wall to the left or right.
7. **Extras** go only on free ground outside: the wing at the back, towers
   at hall corners, stacks behind, tanks beside a hall, then trees.

## Not yet

- Parts moved by hand on the floor plan don't carry over to a split.
- Halls apart from the spine, joined by bridges.
- Choosing a style; keeping parts of a design while the rest changes.
- Pieces as the game's buildables, for the game mod and for their cost in
  the [build list](floor-plan.md#build-list), which counts them by size.
