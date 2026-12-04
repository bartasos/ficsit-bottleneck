# Bottleneck+

Factory and production planner for Satisfactory, with support for modded
games — first of all Satisfactory Plus. Recipes come from an export of your own
game, so the planner always matches your game version and mod list.

Live at <https://ficsit-bottleneck.bartasos.workers.dev>; still in
development, see [docs/roadmap.md](docs/roadmap.md).

## Quick start

Needs Node 24+ and pnpm ([docs/build.md](docs/build.md)).

```powershell
pnpm install
pnpm dev
```

## Documentation

[AGENTS.md](AGENTS.md) is the entry point: workflow, conventions and an index
of the topic docs in [docs/](docs/).

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). The Oodle decoder is built from
[oozextract](https://crates.io/crates/oozextract), a Rust port of
[ooz](https://github.com/powzix/ooz) (GPL-3.0-or-later); its build is in
[tools/kraken-wasm/](tools/kraken-wasm/).
