# Finished building

A finished factory building drawn around the [floor plan](floor-plan.md):
walls, windows, roof, entrance and grounds, another design at a click
(asked for 2026-12-26). `designBuilding` in `src/core/building.ts` turns
the floor and a **seed** into pieces; `src/ui/building-scene.ts` draws them
in 3D ([ui.md](ui.md#floor-plan)).

## What holds for every design

- **The floor is not changed.** Machines, belts and pipes stay where the
  floor plan puts them, and no piece runs into one (tested over 150 seeds
  on three floors).
- **The same floor and seed give the same building.** The plan keeps only
  the seed (`design`), so a design is shared and undone like any edit. A
  change to the generator changes what an old seed looks like.
- **On the game's grid:** foundations and roofs 8 × 8 m, walls 8 × 4 m,
  roofs that climb 1, 2 or 4 m per foundation. Pillars, beams, canopies,
  railings and lamps are sized by eye.

> **Partial picture:** pieces are not matched to the game's buildables yet,
> and are not in the build list. The 1, 2 and 4 m roofs are the base
> game's; which wall, window and pillar each piece would be is open.

## From a seed to a style

`styleOf` picks from the seed alone, whatever the floor: one of 6 roofs,
4 window patterns, 8 palettes, the bay between pilasters, the pitch, how
many halls at most, an accent stripe, the front, a side wing, towers and
chimney stacks. "Regenerate" takes a random seed whose roof and palette
both differ from the ones shown (`nextSeed`).

These are the variations of **one style**, a brick-and-steel works. A
second style means other rules, not more numbers here.

## From a floor to a building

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
   A lower hall's roof stays under the eaves of a taller neighbour, or is
   flat.
5. **Walls:** each stretch of wall is composed on its own, symmetric about
   its middle.
6. **Doors:** the main entrance in the middle of the main hall's front; a
   gate beside each resource, supply or product box that stands at an
   outer wall to the left or right.
7. **Extras** go only on free ground outside: the wing at the back, towers
   at hall corners, stacks behind.

## Not yet

- Splitting a plan over several buildings or storeys. The user allowed it
  for generated buildings (2026-12-26); the floor plan itself stays one
  floor.
- More styles; keeping parts of a design while the rest changes.
- Pieces as the game's buildables, for a build list and the game mod.
