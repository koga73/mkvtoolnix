# mkvtoolnix

Installs MkvToolNix CLI tools cross-platform and provides a light wrapper

## CLI Tools

- **mkvmerge.exe**: Creates Matroska (.mkv) and WebM files by merging video, audio, and subtitle streams from other formats.
- **mkvextract.exe**: Pulls individual tracks, chapters, tags, or attachments out of an MKV file into separate files.
- **mkvinfo.exe**: Reads and lists all the technical details, track info, and internal elements inside an MKV file.
- **mkvpropedit.exe**: Edits file properties—like track names, default flags, headers, and chapters—in-place without remuxing the entire file.

## Using the mkvpropedit wrapper

The package exports a fluent, chainable wrapper around `mkvpropedit` that mirrors the options documented in [docs/mkvpropedit.html](docs/mkvpropedit.html).

```js
import MkvPropEdit from "mkvtoolnix/mkvpropedit";

new MkvPropEdit("movie.mkv")
	.edit()
	.set("title", "My Movie")
	.edit("track:a1")
	.set("language", "eng")
	.set("flag-default", 0)
	.chapters("chapters.txt")
	.save();
```

The chain is read top to bottom:

- `edit()` starts a section of properties to change. With no argument it targets the segment info (the file's title, unique ID, etc.); pass a selector to target a track: `track:1` (first track), `track:a1` (first audio track), `track:v1` (first video track), `track:=<uid>` (by track UID), or `track:@<number>` (by track number).
- `set(key, value)` changes a property, `add(key, value)` appends a value, and `delete(key)` removes a property. All three apply to the most recent `edit()` section.
- `tags(selector, filename)` replaces tags — `tags("all", "tags.xml")` for the whole file, `tags("track:a1", ...)` for one track, and `tags("all")` (no filename) to remove them.
- `chapters("chapters.txt")` adds or replaces chapters; `chapters()` with no filename removes them.
- `addTrackStatisticsTags()` / `deleteTrackStatisticsTags()` manage the B-Frame statistics tags.
- Attachments: `addAttachment("font.ttf")`, `replaceAttachment("name:Old.ttf", "New.ttf")`, `updateAttachment(selector)`, `deleteAttachment(selector)`. The selector is an ID number, `=uid`, `name:<name>`, or `mime-type:<mime-type>`. Call `attachmentName()`, `attachmentMimeType()`, `attachmentDescription()`, or `attachmentUid()` right before the attachment action to set its metadata.
- `save()` runs `mkvpropedit` synchronously and throws if the edit fails or if nothing was queued. `run()` is the async equivalent and resolves with `{ code, stdout, stderr }` — exit code 0 means success, 1 means warnings, 2 means an error (see the docs for details).

Global options are also chainable and apply to the whole run, e.g. `.listPropertyNames()` (print all property names and exit), `.parseMode("full")`, `.uiLanguage("de")`, `.redirectOutput("log.txt")`, `.verbose()`, `.help()`, or `.version()`. They can be combined freely with the actions above.

## Using the mkvinfo wrapper

The package exports a fluent, chainable wrapper around `mkvinfo` that mirrors the options documented in [docs/mkvinfo.html](docs/mkvinfo.html).

```js
import MkvInfo from "mkvtoolnix/mkvinfo";

new MkvInfo("movie.mkv")
	.trackInfo()
	.summary()
	.getInfoSync();
```

The chain is read top to bottom. mkvinfo is read-only — it never modifies the file, it only prints info (or redirects it to a log file) — and the source file path is always emitted last, after every option:

- Verbosity: `all()` (`-a`), `summary()` (`-s`), `verbose()` (`-v`), `trackInfo()` (`-t`), `size()` (`-z`).
- Element positions: `hexPositions()` (`-p`), `positions()` (`-P`).
- Checksums and hex dumps: `checksums()` (`-c`), `hexdump()` (`-x`), `fullHexdump()` (`-X`).
- `continue()` (`-o`): continue processing regardless of verbosity level.
- Charsets: `commandLineCharset(charset)` (`--command-line-charset`), `outputCharset(charset)` (`--output-charset`).
- `redirectOutput(fileName)` (`-r`): write the output to a file instead of stdout. `output(fileName)` is an alias for the same thing.
- `noBom()` (`--no-bom`): write output without a BOM (used together with `redirectOutput()`).
- `uiLanguage(code)` (`--ui-language`): show UI in the given language; `uiLanguage("list")` lists available translations.
- `abortOnWarnings()` (`--abort-on-warnings`): abort after the first warning (exit code 1).
- `debug(topic)` (`--debug`): enable debug logging for a topic; repeat the call for more topics.
- `engage(feature)` (`--engage`): engage an experimental feature; repeat the call for more; `engage("list")` lists valid features.
- `guiMode()` (`--gui-mode`): emit GUI-oriented output (no colors, no excessive detail).
- Terminal options: `help()` (`-h`) prints help, `version()` (`-V`) prints the version, `optionsFile(fileName)` (`@<file>`) reads extra options from a JSON options file (see "Option files" in docs/mkvmerge.html).

`getInfoSync()` runs `mkvinfo` synchronously and throws if nothing was queued or if the tool fails. `getInfo()` is the async equivalent and resolves with `{ code, stdout, stderr }` — exit code 0 means success, 1 means warnings, 2 means an error.

Global options are also chainable, e.g. `.uiLanguage("de")`, `.redirectOutput("log.txt")`, `.verbose()`, `.help()`, or `.version()`. Any other global that should apply to the whole run can be passed via `withOptions()`, which accepts `ui-language`, `command-line-charset`, `output-charset`, `redirect-output`, and `no-bom` keys (anything else throws `Unknown option: <key>`).

### Running the tests

```bash
npm test
```

The test suite needs the `mkvpropedit`, `mkvmerge`, and `mkvinfo` binaries on your PATH or in the default install location (`C:\Program Files\mkvtoolnix` on Windows). If they aren't found, the integration tests are skipped and the argument-building tests still run.