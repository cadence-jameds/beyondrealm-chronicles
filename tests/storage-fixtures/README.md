# v0.1 production fixtures

These are **synthetic playthroughs through the delivered v0.1 production Worker**, not someone’s personal save, a hand-built row snapshot, or an E01 fixture. Browser: Chromium 141.0.7390.37, real IndexedDB and Web Locks; the harness injected only deterministic wall-clock observations on an isolated origin.

- ZIP: `Beyondrealm_Chronicles_v0.1.0-prototype.zip`
- ZIP SHA-256: `e22afd223bc4cc018a2d0e5b9af7172babafc285ab70927e4649463efd3ce25d`
- Source commit: `116270f007fb0733ec89f2917c6701e31e46e5ec`
- Original, uninstrumented Worker SHA-256: `7dacb5c3a49423105e4347dc4beec9cb538b8dd8369cdfed982585e9dfe3a838`

The harness runs the actual new-game, hire, depart, time-intake, checkpoint, export and staged import operations on the old engine. `v0.1-traveling.brc` records a real edge in progress, `v0.1-mid-combat.brc` includes an active battle, its RNG stream and a pending event, and `v0.1-expected-final.brc` is the old engine’s result from a fresh-browser import through the same 8-hour observation. All are binary backups emitted by the old game and retained unchanged. Hashes and virtual-wall boundaries are in `v0.1-browser-expected.json`.

`tests/storage-legacy.test.ts` uses these immutable bytes against the current contract. The native-browser harness `tests/storage-legacy-browser.mjs` separately generates a fresh old normal-play session and compares old versus new outcomes; its default generated evidence directory is outside the repo. The harness verifies the original Worker bytes before adding its test-only time observation (never shipped).

Rollback means loading a protected **pre-upgrade** backup into a clean old-version profile; it does not downgrade later v0.2 progress or merge timelines between game versions.
