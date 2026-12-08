# AGENTS.md

Check docs in ./docs directory

There is a test mkv file in ./test/mkv_original/Big_Buck_Bunny_1080_10s_2MB.mkv - DO NOT DELETE OR MODIFY THE ORIGINAL FILE. Instead, make a copy or output modified files to ./test/mkv_modified/

## Technical notes

### Source of truth

- `docs/mkvpropedit.html` is the sole documentation source for the `src/mkvpropedit.js` wrapper. The wrapper must cover exactly the options documented there. Options that exist in the binary but not in the HTML (e.g. `-q/--quiet`, `--chapter-charset`, `--flush-on-close`) are intentionally NOT exposed.

### src/mkvpropedit.js design

- Fluent wrapper over the `mkvpropedit` CLI. Arg order follows the documented synopsis: `[options] {source-filename} {actions}` — global options first, then the resolved file path, then actions in call order.
- State lives in underscore-prefixed fields (`_parseMode`, `_redirectOutput`, ...). **Do not name instance fields after fluent methods** — an instance field shadows the prototype method on the instance (e.g. `this.listPropertyNames = false` silently broke `m.listPropertyNames()`).
- `edit()` always pushes a new section entry; `buildArgs()` suppresses a repeated `--edit` when the selector matches the previous section's selector (`lastEdit` is a local variable in `buildArgs`, not instance state). Section aliases `info`/`segment_info`/`segmentinfo` normalize to the same null (segment info) selector, which emits no `--edit` flag.
- `set()` uses a Map (last value wins), `add()` an array (all values kept), `delete()` a Set (deduped).
- Attachment options (`attachmentName/MimeType/Description/Uid`) are captured on a `pendingAttachment` object and attached to the *next* attachment action only; they are emitted immediately before that action, as the docs require.
- `withOptions()` supports only `ui-language`, `parse-mode`, and `redirect-output`; any other key throws `Unknown option: <key>`.
- `run()` resolves `{ code, stdout, stderr }` for every exit code (0 success, 1 warnings, 2 error) and only rejects on spawn failure; `save()` is the sync variant and throws `No operations to apply` when neither actions nor a terminal option (`listPropertyNames`/`help`/`version`/`optionsFile`) was queued.
- `findMkvPropEdit()` searches PATH (honoring PATHEXT) then default install dirs: `C:\Program Files\mkvtoolnix`, `C:\Program Files (x86)\mkvtoolnix` (win32), `/usr/bin`, `/usr/local/bin`, `/opt/homebrew/bin` (unix).

### Testing

- `npm test` runs mocha over `test/*.js` (chai for assertions).
- `test/mkvpropedit.test.js` has three layers: exact `buildArgs()` argument-vector unit tests, `save()`/chaining tests, and integration tests that run the real binary.
- Integration tests copy `test/fixtures/probe/probe.mkv` (a real Matroska fixture: title, one PCM audio track `eng`, 2 chapters, 1 track tag) into `test/mkv_modified/probe/integ-*.mkv` and verify results with `mkvmerge --identify -F json`. Fixtures (plus `chapters.txt`, `tags.xml`, `tone.wav`) live in git-tracked `test/fixtures/probe/` so `npm run clean` (which deletes `test/mkv_modified/`) can't remove them; the test file recreates the output dirs with `mkdirSync(..., { recursive: true })` at load time. Key JSON paths: `container.properties.title`, `tracks[0].properties.{language,default_track}`, `attachments[0].{file_name,content_type,description}`, `chapters[].num_entries` (or `[]`), `track_tags[].num_entries` (or `[]`).
- Integration tests auto-skip when the binaries aren't found. `mkvmerge` is NOT on PATH — resolve it relative to the `mkvpropedit` location (`C:\Program Files\mkvtoolnix\mkvmerge.exe`).
- The original `test/mkv_original/Big_Buck_Bunny_1080_10s_2MB.mkv` is actually an MP4 (despite the name) and is used read-only to assert exit code 2.

### Environment gotchas

- `node`/`npm` on PATH may be broken nvm shims ("No active Node.js version is configured"). A known-good binary: `C:\Users\AJ\AppData\Local\Author Software\nvm\installs\v24.22.3\node.exe`. Run mocha directly: `& <node> node_modules\mocha\bin\mocha.js`.
- PowerShell drops empty-string arguments to native exes (`--chapters ""` fails with "Missing argument"); verify empty-arg behavior through node, not the shell.
- Prettier is not installed; match its config manually (tabs, tabWidth 4, printWidth 120, double quotes, semicolons, no trailing commas).

