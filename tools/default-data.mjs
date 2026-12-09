// Node can't resolve the app's extensionless TypeScript imports itself; Vite can.
import { runnerImport } from 'vite'

const { module } = await runnerImport('./tools/default-data.ts')
try {
  await module.main(process.argv[2] ?? process.env.SATISFACTORY_DIR)
} catch (e) {
  console.error(e instanceof Error ? e.message : e)
  process.exitCode = 1
}
