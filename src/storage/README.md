# Persistence adapter

The browser adapter in this directory is the only IndexedDB writer for active saves. Fixture and prototype authority are separate database profiles; the reserved formal save database is never opened by this adapter. The files in `assets/` are byte-for-byte RC2 inputs from the v0.6.1 engineering package, shared by the IndexedDB layout and fixture validation.

- A caller computes a snapshot outside the transaction. The adapter checks the registered contract, derived indexes, cross-record guards, and state/integrity hashes; under the per-save Web Lock, it compares the original authority against the live data inside one transaction. Only a completed transaction returns success. If a lock manager is absent, the adapter refuses writes.
- Snapshot replacement is positional only within the *same* logical save identity. Backup import parses and validates isolated bytes before writing, rejects mixed profiles, and requires explicit replacement plus successful protection of the current save. Failed import does not change the current save.
- Metadata/configuration and separately protected backup bytes are not alternate records that can issue game effects.
- The registered v0.1 → v0.2 in-place record schema change preserves the database/profile and save ID. The v0.2 contract must authenticate the v0.1 snapshot with the original projection before defaulting any newly introduced fields. The first schema-changing transaction requires a completed `protectSchemaUpgrade` callback for exact original export bytes; callback failure leaves the v0.1 save unchanged. Existing receipts, terminal events, audit records, and pending event envelopes must remain unchanged except for their envelope schema pin. Later v0.2 commits are not duplicate migrations. To roll back, restore the protected pre-upgrade backup in a clean v0.1 installation; this is not a downgrade of later v0.2 progress.

- `PrototypeContract` is intentionally distinct from the reference schema. The game owns prototype data identity, effect legitimacy, pin availability, and field validation; a fixture save is not a playable or migratable protagonist save.
- The RC2 interpreter in `schema.ts` supports the keywords used by the bundled exact schemas. It is not a general-purpose JSON Schema implementation.

## Verification

`npm test -- tests/storage.test.ts tests/storage-prototype.test.ts` is the fast suite with a simulated IndexedDB and lock adapter. It covers profile isolation, CAS, malformed/unknown rows, derived indexes, durability contract, durable duplicate command intake, frozen clock intervals, rejected unauthorized wallet changes, backup validation/restore protection, and prototype persistence and replay: one offline 8-hour interval through persisted checkpoints matches the final semantic hash from eight 1-hour intervals for the same save and immutable command trace. Both paths settle the same expedition once.

Native browser check (run Vite and Playwright in the same network namespace):

```sh
npm exec vite -- --host 127.0.0.1 --port 43971 --strictPort &
serve=$!
trap 'kill "$serve"' EXIT
# Wait for Vite to finish starting before running this.
node tests/storage-browser.mjs
```

Set `CHROMIUM_PATH` when supplying a known Chromium binary instead of the Playwright-managed executable. Checks use an isolated RC2 fixture database, two tabs and real Web Locks, a real worker, real IndexedDB, and simulated mid-transaction abort and quota faults. Fault injection does not establish behavior under physical disk exhaustion or power interruption. These cases do not replace the complete RC2 gate matrix or supported-device gameplay checks.

## v0.1 to v0.2 evidence

`tests/storage-legacy.test.ts` compares the new reducer after persisted old in-flight and old mid-combat checkpoints with the exact old reducer’s final export. `tests/storage-migration.test.ts` injects a protection failure and an IndexedDB transaction abort after protection to show old progress stays usable. See `tests/storage-fixtures/README.md` for v0.1 production bundle and export fingerprints.

To verify the production Worker paths with native Chromium, extract the previously delivered v0.1 ZIP and point the harness at its `game/` folder and the compiled v0.2 distribution:

```sh
BRC_OLD_DIST=/path/to/extracted-v0.1/game BRC_NEXT_DIST=/path/to/v0.2-dist \
  node tests/storage-legacy-browser.mjs
```

This exercises existing same-origin v0.1 data, a clean-profile v0.1 ported backup and a separate rollback to v0.1 using the exact bytes that the v0.2 protector retained. Both v0.2 release candidate paths compare to the old game’s actual settlement authority; only the wall clock is injected to avoid an eight-hour wait. It is not an Android native test or a promise of downgrading new-version progress.
