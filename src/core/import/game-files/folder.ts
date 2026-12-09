import { readFiltrations, type Filtration } from './cleaner'
import { readSteam, type Steam } from './heat'
import { mount, type GameFile } from './io-store'
import type { Decompress } from './kraken'
import { Loader } from './package'
import { portsWith } from './ports'

/** What the game's files say that the export lacks, for the import of the export. */
export type FolderData = Steam & { filtrations: Filtration[] }

/**
 * A game folder opened once for all that is read from it: what the export lacks and the
 * game's files have. `data` goes into the import of the export; `ports` is asked for
 * the machines that import kept.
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
    ports: (machineIds: string[]) => portsWith(loader, machineIds),
  }
}
