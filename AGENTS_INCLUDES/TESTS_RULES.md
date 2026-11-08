# Test rules (g-tagger)

## Strategy

Three layers. `npm test` runs all of them offline: no network, no token, no real audio.

1. **Unit tests** - pure functions (`src/string-utils.ts`, `findMatchingTrack` in
   `src/discogs-search.ts`): string normalization, matching, query building. First choice
   for any bug that can be reduced to "this string in -> that string out".
2. **Search tests on recorded Discogs responses** - `getDataFromDiscogs` runs end to end, but
   its HTTP client replays `test/fixtures/discogs/<case>.json`. Cases are listed in
   `discogsSearchCases` (`test/helpers/discogs-fixtures.ts`): stub mp3 in, expected release id out.
   `searchByMp3` repeats what `processAudioFile` does before searching (read tags, `getAllKindsOfNames`).
    - The replay client is strict: a request missing from the fixture is an error, never
      "0 results". Otherwise a stale fixture would silently pass a search that never ran.
    - After changing search logic, re-record: `npm run record-fixtures -- <case>` (needs
      `DISCOGS_USER_TOKEN` in `.env`). Review the fixture diff: a changed response means
      Discogs data changed, not only the code.
    - `processAudioFile` (`src/process-audio-file.ts`) is tested the same way on a temp copy of a
      stub mp3 (`test/process-audio-file.test.ts`): which tags end up in the file, the skip for
      an already processed file, no rewrite when tags are equal. Never run it on files in `test/fixtures/`.
3. **Stub mp3 fixtures** - `test/fixtures/mp3/*.mp3`, made by
   `npm run make-stub-mp3 -- <real.mp3> <out.mp3>`. They keep the text tags and the
   duration (Xing frame count, shown by Explorer), and they have no real audio,
   cover or lyrics. A stub is under 1 KB, and a test enforces < 16 KB and no `APIC`/`USLT`.

## Bug workflow

1. Reproduce on the real API first, with read-only requests, to see what Discogs really does.
2. Add a stub mp3 and a case to `discogsSearchCases`, record its fixture, and add unit tests for
   the pure function at fault.
3. Confirm the new tests fail **for the reason of the bug** (read the assertion and the search log
   in the failure message), not because of a typo or a missing fixture.
4. If the fix is not in the same commit, mark the failing tests
   `{ todo: '<short reason>, TODO.md item N' }`: they still run and show up in the report, but
   `npm test` stays green. The fix removes the `todo`; a passing `todo` test means it is done.
5. Fix, re-record fixtures, and check that `npm test` is green with no `todo` left for the bug.

## Rules

- Never commit real audio, cover art or lyrics: they are large and copyrighted. Only stubs.
  Real tracks for manual runs live in `test-tracks/` (git-ignored).
- Never write tokens into fixtures. The recorder saves params and response bodies only, and
  refuses to save a fixture that contains the token.
- Tests import only side-effect-free modules. `src/common.ts` reads `.env` and throws without
  a token; `src/logging.ts` opens log files on import. New logic that tests need goes into
  modules with dependencies passed in (see `DiscogsSearchDeps`), not into `mainFunc` closures.
- No real waiting in tests: pass `requestDelayMs: 0`; do not depend on the current date or time.
- Test names are in English. Old Russian names stay until those files are touched anyway.
- Table-driven tests (a `Record<input, expected>` and a loop) are preferred for normalization
  functions: a new case is one line.
- Before every commit: `npm test` and `npm run typecheck`. Plain `tsc` (build) checks `src/` only,
  and `tsx` strips types without checking them, so only `typecheck` covers `test/` and `scripts/`.
