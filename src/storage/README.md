# Persistence adapter

The browser adapter in this directory is the only IndexedDB writer for active saves. Fixture and prototype authority are separate database profiles; the reserved formal save database is never opened by this adapter. The files in `assets/` are byte-for-byte RC2 inputs from the v0.6.1 engineering package, shared by the IndexedDB layout and fixture validation.

- A caller computes a snapshot outside the transaction. The adapter checks the registered contract, derived indexes, cross-record guards, and state/integrity hashes; under the per-save Web Lock, it compares the original authority against the live data inside one transaction. Only a completed transaction returns success. If a lock manager is absent, the adapter refuses writes.
- Snapshot replacement is positional only within the *same* logical save identity. Backup import parses and validates isolated bytes before writing, rejects mixed profiles, and requires explicit replacement plus successful protection of the current save. Failed import does not change the current save.
- Metadata/configuration and separately protected backup bytes are not alternate records that can issue game effects.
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
