import { readFiltrations, type Filtration } from './cleaner'
import { readSteam, type Steam } from './heat'
import { mount, type GameFile } from './io-store'
import type { Decompress } from './kraken'
import { Loader } from './package'
import type { DataPack } from '../../pack'
import { platformBoxes } from './platforms'
import { portsWith } from './ports'

/** What the game's files say that the export lacks, for the import of the export. */
export type FolderData = Steam & { filtrations: Filtration[] }

/**
 * A game folder opened once for all that is read from it: what the export lacks and the
 * game's files have. `data` goes into the import of the export; `built` takes the pack
 * that import made and gives its machines, splitters, mergers and junctions their ports, and
 * a footprint to the machines on a platform.
 */
export async function openFolder(files: GameFile[], decompress: Decompress) {
  const m = await mount(files)
  const loader = await Loader.open(m, decompress)
  const cleaner = await readFiltrations(m, loader)
  const steam = await readSteam(m, loader)
  const data: FolderData = {
    filtrations: cleaner.filtrations,
    boilings: steam.boilings,
    burns: steam.burns,
  }
  return {
    /** Mods installed in the folder. */
    mods: m.mods,
    data,
    warnings: [...cleaner.warnings, ...steam.warnings],
    built: async (pack: DataPack): Promise<{ pack: DataPack; warnings: string[] }> => {
      const { machines } = pack
      const fittings = { ...pack.fittings }
      const joints = (['splitter', 'merger', 'junction'] as const).flatMap((f) => {
        const b = fittings[f]
        return b?.id ? [{ f, b, id: b.id }] : []
      })
      const { ports, warnings } = await portsWith(
        loader,
        [...machines, ...joints].map((x) => x.id),
      )
      for (const { f, b, id } of joints) fittings[f] = { ...b, ports: ports.get(id) }
      // a machine whose class can't be read has its warning from the ports already
      const bare = machines.filter((x) => !x.footprint && ports.has(x.id)).map((x) => x.id)
      const sizes = await platformBoxes(m, loader, bare)
      return {
        pack: {
          ...pack,
          machines: machines.map((x) => ({
            ...x,
            ports: ports.get(x.id),
            ...sizes.sizes.get(x.id),
          })),
          ...(pack.fittings && { fittings }),
        },
        warnings: [...warnings, ...sizes.warnings],
      }
    },
  }
}
