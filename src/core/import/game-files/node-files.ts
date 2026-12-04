import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { GameFile } from './io-store'

/** The files under `root` as the reader takes them, for tests against a local install (Node only). */
export function nodeFiles(root: string): GameFile[] {
  const out: GameFile[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else {
        out.push({
          path: relative(root, full).replaceAll('\\', '/'),
          size: statSync(full).size,
          read: async (offset, length) => {
            const buf = new Uint8Array(length)
            const fd = openSync(full, 'r')
            try {
              readSync(fd, buf, 0, length, offset)
            } finally {
              closeSync(fd)
            }
            return buf
          },
        })
      }
    }
  }
  walk(root)
  return out
}
