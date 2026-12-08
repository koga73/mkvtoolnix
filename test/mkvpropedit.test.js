import { expect } from "chai";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import MkvPropEdit from "../src/mkvpropedit.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const join = (...parts) => path.join(repoRoot, ...parts);

// The real Matroska fixture used for integration tests, plus the chapter/tag
// files and audio clip the tests attach. The MP4 file in test/mkv_original is
// intentionally never modified.
const FIXTURE_DIR = join("test", "fixtures", "probe");
const PROBE_SRC = path.join(FIXTURE_DIR, "probe.mkv");
// All test outputs go to test/mkv_modified, which `npm run clean` removes.
const PROBE_DIR = join("test", "mkv_modified", "probe");
const ORIGINAL_MP4 = join("test", "mkv_original", "Big_Buck_Bunny_1080_10s_2MB.mkv");

// Ensure the output directories exist (recursive is a no-op when they do).
fs.mkdirSync(join("test", "mkv_modified"), { recursive: true });
fs.mkdirSync(PROBE_DIR, { recursive: true });

function mkvToolNixDir() {
	const candidates =
		process.platform === "win32"
			? [
					path.join(process.env["ProgramFiles"] ?? "", "mkvtoolnix"),
					path.join(process.env["ProgramFiles(x86)"] ?? "", "mkvtoolnix")
				]
			: ["/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"];
	return candidates.find((c) => c !== "" && fs.existsSync(path.join(c, process.platform === "win32" ? "mkvpropedit.exe" : "mkvpropedit"))) ?? null;
}

const toolDir = mkvToolNixDir();

function mkvmerge() {
	return path.join(toolDir, process.platform === "win32" ? "mkvmerge.exe" : "mkvmerge");
}

function freshProbe(name) {
	const dest = path.join(PROBE_DIR, `${name}.mkv`);
	fs.copyFileSync(PROBE_SRC, dest);
	return dest;
}

function identify(file) {
	const out = execFileSync(mkvmerge(), ["--identify", "-F", "json", file], { encoding: "utf8" });
	return JSON.parse(out);
}

describe("MkvPropEdit", () => {
	describe("buildArgs", () => {
		it("resolves the file path and places it before the actions", () => {
			const args = new MkvPropEdit("video.mkv").buildArgs();
			expect(args).to.deep.equal([join("video.mkv")]);
		});

		it("applies set() to the default (segment info) target without --edit", () => {
			const args = new MkvPropEdit("video.mkv").set("title", "My Movie").buildArgs();
			expect(args).to.deep.equal([join("video.mkv"), "--set", "title=My Movie"]);
		});

		it("keeps only the last value when set() is called twice for the same key", () => {
			const args = new MkvPropEdit("video.mkv").set("title", "First").set("title", "Second").buildArgs();
			expect(args).to.deep.equal([join("video.mkv"), "--set", "title=Second"]);
		});

		it("keeps all values when add() is called repeatedly for the same key", () => {
			const args = new MkvPropEdit("video.mkv").add("tag", "a").add("tag", "b").buildArgs();
			expect(args).to.deep.equal([join("video.mkv"), "--add", "tag=a", "--add", "tag=b"]);
		});

		it("deduplicates repeated delete() calls for the same key", () => {
			const args = new MkvPropEdit("video.mkv").delete("name").delete("name").buildArgs();
			expect(args).to.deep.equal([join("video.mkv"), "--delete", "name"]);
		});

		it("scopes operations to the selector passed to edit()", () => {
			const args = new MkvPropEdit("video.mkv").edit("track:a1").set("language", "eng").buildArgs();
			expect(args).to.deep.equal([join("video.mkv"), "--edit", "track:a1", "--set", "language=eng"]);
		});

		it("emits --edit sections in creation order", () => {
			const args = new MkvPropEdit("video.mkv")
				.edit("track:a1")
				.set("language", "eng")
				.edit("segment info")
				.set("title", "T")
				.edit("track:v1")
				.set("name", "Video")
				.buildArgs();
			expect(args).to.deep.equal([
				join("video.mkv"),
				"--edit",
				"track:a1",
				"--set",
				"language=eng",
				"--set",
				"title=T",
				"--edit",
				"track:v1",
				"--set",
				"name=Video"
			]);
		});

		it("reuses the selector when the same one is reopened without an intervening section", () => {
			const args = new MkvPropEdit("video.mkv")
				.edit("track:a1")
				.set("a", "1")
				.edit("track:a1")
				.set("b", "2")
				.buildArgs();
			expect(args).to.deep.equal([
				join("video.mkv"),
				"--edit",
				"track:a1",
				"--set",
				"a=1",
				"--set",
				"b=2"
			]);
		});

		it("skips sections that ended up with no operations", () => {
			const args = new MkvPropEdit("video.mkv").edit("track:a1").edit("segment info").set("title", "T").buildArgs();
			expect(args).to.deep.equal([join("video.mkv"), "--set", "title=T"]);
		});

		it("treats edit(null), edit('segment info'), and the default target as the same section", () => {
			const args = new MkvPropEdit("video.mkv")
				.set("title", "T")
				.edit(null)
				.set("uniqueID", "x")
				.edit("segment info")
				.set("muxingApplication", "y")
				.buildArgs();
			expect(args).to.deep.equal([
				join("video.mkv"),
				"--set",
				"title=T",
				"--set",
				"uniqueID=x",
				"--set",
				"muxingApplication=y"
			]);
		});

		it("coerces non-string values to strings", () => {
			const args = new MkvPropEdit("video.mkv").set("default", 1).add("flag", true).buildArgs();
			expect(args).to.deep.equal([join("video.mkv"), "--set", "default=1", "--add", "flag=true"]);
		});

		describe("edit selectors", () => {
			it("supports all documented segment-info aliases", () => {
				for (const selector of ["info", "segment_info", "segmentinfo"]) {
					expect(new MkvPropEdit("v.mkv").edit(selector).set("title", "T").buildArgs()).to.deep.equal([
						join("v.mkv"),
						"--set",
						"title=T"
					]);
				}
			});

			it("supports track:n, track:tN, track:=uid, and track:@number selectors", () => {
				expect(new MkvPropEdit("v.mkv").edit("track:1").set("name", "x").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--edit",
					"track:1",
					"--set",
					"name=x"
				]);
				expect(new MkvPropEdit("v.mkv").edit("track:a1").set("name", "x").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--edit",
					"track:a1",
					"--set",
					"name=x"
				]);
				expect(new MkvPropEdit("v.mkv").edit("track:=123456789").set("name", "x").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--edit",
					"track:=123456789",
					"--set",
					"name=x"
				]);
				expect(new MkvPropEdit("v.mkv").edit("track:@2").set("name", "x").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--edit",
					"track:@2",
					"--set",
					"name=x"
				]);
			});
		});

		describe("global options", () => {
			it("emits --list-property-names", () => {
				expect(new MkvPropEdit("v.mkv").listPropertyNames().buildArgs()).to.deep.equal([
					"--list-property-names",
					join("v.mkv")
				]);
			});

			it("emits --parse-mode", () => {
				expect(new MkvPropEdit("v.mkv").parseMode("full").buildArgs()).to.deep.equal([
					"--parse-mode",
					"full",
					join("v.mkv")
				]);
			});

			it("emits --enable-legacy-font-mime-types", () => {
				expect(new MkvPropEdit("v.mkv").enableLegacyFontMimeTypes().buildArgs()).to.deep.equal([
					"--enable-legacy-font-mime-types",
					join("v.mkv")
				]);
			});

			it("emits --disable-language-ietf", () => {
				expect(new MkvPropEdit("v.mkv").disableLanguageIETF().buildArgs()).to.deep.equal([
					"--disable-language-ietf",
					join("v.mkv")
				]);
			});

			it("emits --normalize-language-ietf", () => {
				expect(new MkvPropEdit("v.mkv").normalizeLanguageIETF("canonical").buildArgs()).to.deep.equal([
					"--normalize-language-ietf",
					"canonical",
					join("v.mkv")
				]);
			});

			it("emits --command-line-charset", () => {
				expect(new MkvPropEdit("v.mkv").commandLineCharset("UTF-8").buildArgs()).to.deep.equal([
					"--command-line-charset",
					"UTF-8",
					join("v.mkv")
				]);
			});

			it("emits --output-charset", () => {
				expect(new MkvPropEdit("v.mkv").outputCharset("UTF-8").buildArgs()).to.deep.equal([
					"--output-charset",
					"UTF-8",
					join("v.mkv")
				]);
			});

			it("emits --redirect-output (and the output() alias)", () => {
				expect(new MkvPropEdit("v.mkv").redirectOutput("out.log").buildArgs()).to.deep.equal([
					"--redirect-output",
					join("out.log"),
					join("v.mkv")
				]);
				expect(new MkvPropEdit("v.mkv").output("out.log").buildArgs()).to.deep.equal([
					"--redirect-output",
					join("out.log"),
					join("v.mkv")
				]);
			});

			it("emits --no-bom", () => {
				expect(new MkvPropEdit("v.mkv").noBom().buildArgs()).to.deep.equal(["--no-bom", join("v.mkv")]);
			});

			it("emits --ui-language", () => {
				expect(new MkvPropEdit("v.mkv").uiLanguage("de").buildArgs()).to.deep.equal([
					"--ui-language",
					"de",
					join("v.mkv")
				]);
			});

			it("emits --abort-on-warnings", () => {
				expect(new MkvPropEdit("v.mkv").abortOnWarnings().buildArgs()).to.deep.equal([
					"--abort-on-warnings",
					join("v.mkv")
				]);
			});

			it("emits --debug for each topic", () => {
				expect(new MkvPropEdit("v.mkv").debug("a").debug("b").buildArgs()).to.deep.equal([
					"--debug",
					"a",
					"--debug",
					"b",
					join("v.mkv")
				]);
			});

			it("emits --engage for each feature", () => {
				expect(new MkvPropEdit("v.mkv").engage("x").buildArgs()).to.deep.equal(["--engage", "x", join("v.mkv")]);
			});

			it("emits --gui-mode", () => {
				expect(new MkvPropEdit("v.mkv").guiMode().buildArgs()).to.deep.equal(["--gui-mode", join("v.mkv")]);
			});

			it("emits -v for verbose", () => {
				expect(new MkvPropEdit("v.mkv").verbose().buildArgs()).to.deep.equal(["-v", join("v.mkv")]);
			});

			it("emits --help", () => {
				expect(new MkvPropEdit("v.mkv").help().buildArgs()).to.deep.equal(["--help", join("v.mkv")]);
			});

			it("emits --version", () => {
				expect(new MkvPropEdit("v.mkv").version().buildArgs()).to.deep.equal(["--version", join("v.mkv")]);
			});

			it("emits @options-file references", () => {
				expect(new MkvPropEdit("v.mkv").optionsFile("opts.json").buildArgs()).to.deep.equal([
					`@${join("opts.json")}`,
					join("v.mkv")
				]);
			});

			it("places global options before the source file and actions", () => {
				const args = new MkvPropEdit("video.mkv")
					.uiLanguage("en")
					.parseMode("full")
					.edit("track:a1")
					.set("language", "eng")
					.buildArgs();
				expect(args).to.deep.equal([
					"--parse-mode",
					"full",
					"--ui-language",
					"en",
					join("video.mkv"),
					"--edit",
					"track:a1",
					"--set",
					"language=eng"
				]);
			});
		});

		describe("withOptions", () => {
			it("maps supported keys to their fluent methods", () => {
				const m = new MkvPropEdit("video.mkv").withOptions({
					"ui-language": "en",
					"parse-mode": "full",
					"redirect-output": "out.log"
				});
				expect(m.buildArgs()).to.deep.equal([
					"--parse-mode",
					"full",
					"--redirect-output",
					join("out.log"),
					"--ui-language",
					"en",
					join("video.mkv")
				]);
			});

			it("throws on unknown option keys", () => {
				expect(() => new MkvPropEdit("video.mkv").withOptions({ "--no-validation": true })).to.throw(
					"Unknown option: --no-validation"
				);
			});
		});

		describe("tags and chapters", () => {
			it("emits --tags with the all selector", () => {
				expect(new MkvPropEdit("v.mkv").tags("all", "tags.xml").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--tags",
					"all:tags.xml"
				]);
			});

			it("emits --tags with the global selector", () => {
				expect(new MkvPropEdit("v.mkv").tags("global", "tags.xml").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--tags",
					"global:tags.xml"
				]);
			});

			it("emits --tags with a track selector", () => {
				expect(new MkvPropEdit("v.mkv").tags("track:a1", "tags.xml").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--tags",
					"track:a1:tags.xml"
				]);
			});

			it("emits --tags with an empty filename to remove tags", () => {
				expect(new MkvPropEdit("v.mkv").tags("all").buildArgs()).to.deep.equal([join("v.mkv"), "--tags", "all:"]);
			});

			it("emits --chapters with a filename", () => {
				expect(new MkvPropEdit("v.mkv").chapters("chapters.txt").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--chapters",
					"chapters.txt"
				]);
			});

			it("emits --chapters with an empty filename to remove chapters", () => {
				expect(new MkvPropEdit("v.mkv").chapters().buildArgs()).to.deep.equal([join("v.mkv"), "--chapters", ""]);
			});

			it("emits --add-track-statistics-tags", () => {
				expect(new MkvPropEdit("v.mkv").addTrackStatisticsTags().buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--add-track-statistics-tags"
				]);
			});

			it("emits --delete-track-statistics-tags", () => {
				expect(new MkvPropEdit("v.mkv").deleteTrackStatisticsTags().buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--delete-track-statistics-tags"
				]);
			});
		});

		describe("attachments", () => {
			it("emits --add-attachment", () => {
				expect(new MkvPropEdit("v.mkv").addAttachment("font.ttf").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--add-attachment",
					"font.ttf"
				]);
			});

			it("emits --replace-attachment with selector:filename", () => {
				expect(new MkvPropEdit("v.mkv").replaceAttachment("name:Comic.ttf", "Arial.ttf").buildArgs()).to.deep.equal(
					[
						join("v.mkv"),
						"--replace-attachment",
						"name:Comic.ttf:Arial.ttf"
					]
				);
			});

			it("emits --update-attachment with the selector", () => {
				expect(new MkvPropEdit("v.mkv").updateAttachment("name:Comic.ttf").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--update-attachment",
					"name:Comic.ttf"
				]);
			});

			it("emits --delete-attachment with the selector", () => {
				expect(new MkvPropEdit("v.mkv").deleteAttachment("2").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--delete-attachment",
					"2"
				]);
			});

			it("supports all documented attachment selector forms", () => {
				expect(new MkvPropEdit("v.mkv").deleteAttachment("1").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--delete-attachment",
					"1"
				]);
				expect(new MkvPropEdit("v.mkv").deleteAttachment("=123456789").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--delete-attachment",
					"=123456789"
				]);
				expect(new MkvPropEdit("v.mkv").deleteAttachment("name:Comic.ttf").buildArgs()).to.deep.equal([
					join("v.mkv"),
					"--delete-attachment",
					"name:Comic.ttf"
				]);
				expect(new MkvPropEdit("v.mkv").deleteAttachment("mime-type:application/x-truetype-font").buildArgs()).to.deep.equal(
					[
						join("v.mkv"),
						"--delete-attachment",
						"mime-type:application/x-truetype-font"
					]
				);
			});

			it("emits attachment options before the attachment action they apply to", () => {
				const args = new MkvPropEdit("v.mkv")
					.attachmentName("Arial.ttf")
					.attachmentMimeType("application/x-truetype-font")
					.attachmentDescription("The Arial font")
					.attachmentUid(123456789)
					.addAttachment("89719823.ttf")
					.buildArgs();
				expect(args).to.deep.equal([
					join("v.mkv"),
					"--attachment-name",
					"Arial.ttf",
					"--attachment-mime-type",
					"application/x-truetype-font",
					"--attachment-description",
					"The Arial font",
					"--attachment-uid",
					"123456789",
					"--add-attachment",
					"89719823.ttf"
				]);
			});

			it("scopes attachment options to the next attachment action only", () => {
				const args = new MkvPropEdit("v.mkv")
					.attachmentName("A")
					.addAttachment("a.ttf")
					.attachmentName("B")
					.addAttachment("b.ttf")
					.buildArgs();
				expect(args).to.deep.equal([
					join("v.mkv"),
					"--attachment-name",
					"A",
					"--add-attachment",
					"a.ttf",
					"--attachment-name",
					"B",
					"--add-attachment",
					"b.ttf"
				]);
			});
		});
	});

	describe("save", () => {
		it("throws when there are no operations to apply", () => {
			expect(() => new MkvPropEdit("video.mkv").save()).to.throw("No operations to apply");
			expect(() => new MkvPropEdit("video.mkv").edit("track:a1").save()).to.throw("No operations to apply");
		});

		it("recognizes terminal options as work", () => {
			expect(new MkvPropEdit("video.mkv").listPropertyNames().hasTerminalOption()).to.equal(true);
			expect(new MkvPropEdit("video.mkv").help().hasTerminalOption()).to.equal(true);
			expect(new MkvPropEdit("video.mkv").version().hasTerminalOption()).to.equal(true);
			expect(new MkvPropEdit("video.mkv").hasTerminalOption()).to.equal(false);
		});
	});

	describe("chaining", () => {
		it("returns this from all fluent methods", () => {
			const m = new MkvPropEdit("video.mkv");
			expect(m.edit("track:a1")).to.equal(m);
			expect(m.set("language", "eng")).to.equal(m);
			expect(m.add("tag", "x")).to.equal(m);
			expect(m.delete("name")).to.equal(m);
			expect(m.reset()).to.equal(m);
			expect(m.tags("all", "t.xml")).to.equal(m);
			expect(m.chapters("c.txt")).to.equal(m);
			expect(m.addTrackStatisticsTags()).to.equal(m);
			expect(m.deleteTrackStatisticsTags()).to.equal(m);
			expect(m.addAttachment("a.ttf")).to.equal(m);
			expect(m.replaceAttachment("name:x", "y.ttf")).to.equal(m);
			expect(m.updateAttachment("name:x")).to.equal(m);
			expect(m.deleteAttachment("1")).to.equal(m);
			expect(m.attachmentName("n")).to.equal(m);
			expect(m.attachmentMimeType("m")).to.equal(m);
			expect(m.attachmentDescription("d")).to.equal(m);
			expect(m.attachmentUid(1)).to.equal(m);
			expect(m.listPropertyNames()).to.equal(m);
			expect(m.parseMode("full")).to.equal(m);
			expect(m.enableLegacyFontMimeTypes()).to.equal(m);
			expect(m.disableLanguageIETF()).to.equal(m);
			expect(m.normalizeLanguageIETF("off")).to.equal(m);
			expect(m.commandLineCharset("UTF-8")).to.equal(m);
			expect(m.outputCharset("UTF-8")).to.equal(m);
			expect(m.redirectOutput("o.log")).to.equal(m);
			expect(m.output("o.log")).to.equal(m);
			expect(m.noBom()).to.equal(m);
			expect(m.uiLanguage("de")).to.equal(m);
			expect(m.abortOnWarnings()).to.equal(m);
			expect(m.debug("t")).to.equal(m);
			expect(m.engage("f")).to.equal(m);
			expect(m.guiMode()).to.equal(m);
			expect(m.verbose()).to.equal(m);
			expect(m.help()).to.equal(m);
			expect(m.version()).to.equal(m);
			expect(m.optionsFile("o.json")).to.equal(m);
			expect(m.withOptions({ "ui-language": "en" })).to.equal(m);
		});
	});

	describe("integration", () => {
		if (toolDir === null) {
			it("is skipped (mkvtoolnix not found)", () => {});
			return;
		}

		it("lists property names and exits 0", async () => {
			const result = await new MkvPropEdit(PROBE_SRC).listPropertyNames().run();
			expect(result.code).to.equal(0);
			expect(result.stdout).to.include("title");
			expect(result.stdout).to.include("language");
		});

		it("shows version information and exits 0", async () => {
			const result = await new MkvPropEdit(PROBE_SRC).version().run();
			expect(result.code).to.equal(0);
			expect(result.stdout).to.match(/mkvpropedit/);
		});

		it("shows help and exits 0", async () => {
			const result = await new MkvPropEdit(PROBE_SRC).help().run();
			expect(result.code).to.equal(0);
			expect(result.stdout).to.include("mkvpropedit");
		});

		it("sets the segment title", async () => {
			const file = freshProbe("integ-title");
			const result = await new MkvPropEdit(file).edit().set("title", "Integration Title").run();
			expect(result.code).to.equal(0);
			expect(identify(file).container.properties.title).to.equal("Integration Title");
		});

		it("sets track language and flags", async () => {
			const file = freshProbe("integ-track");
			const result = await new MkvPropEdit(file)
				.edit("track:a1")
				.set("language", "ger")
				.set("flag-default", 0)
				.run();
			expect(result.code).to.equal(0);
			const track = identify(file).tracks[0];
			expect(track.properties.language).to.equal("ger");
			expect(track.properties.default_track).to.equal(false);
		});

		it("adds and replaces chapters", async () => {
			const file = freshProbe("integ-chapters");
			const result = await new MkvPropEdit(file).chapters(path.join(FIXTURE_DIR, "chapters.txt")).run();
			expect(result.code).to.equal(0);
			expect(identify(file).chapters[0].num_entries).to.equal(2);
		});

		it("removes all chapters with an empty filename", async () => {
			const file = freshProbe("integ-chapters-remove");
			const result = await new MkvPropEdit(file).chapters().run();
			expect(result.code).to.equal(0);
			expect(identify(file).chapters).to.deep.equal([]);
		});

		it("adds track statistics tags", async () => {
			const file = freshProbe("integ-stats");
			const result = await new MkvPropEdit(file).addTrackStatisticsTags().run();
			expect(result.code).to.equal(0);
			expect(identify(file).track_tags.length).to.be.greaterThan(0);
		});

		it("adds an attachment with name, mime-type, and description", async () => {
			const file = freshProbe("integ-attach");
			const result = await new MkvPropEdit(file)
				.attachmentName("Test Font")
				.attachmentMimeType("application/x-font")
				.attachmentDescription("a test font")
				.addAttachment(path.join(FIXTURE_DIR, "tone.wav"))
				.run();
			expect(result.code).to.equal(0);
			const attachment = identify(file).attachments[0];
			expect(attachment.file_name).to.equal("Test Font");
			expect(attachment.content_type).to.equal("application/x-font");
			expect(attachment.description).to.equal("a test font");
		});

		it("deletes an attachment by name", async () => {
			const file = freshProbe("integ-attach-del");
			await new MkvPropEdit(file)
				.attachmentName("Doomed")
				.addAttachment(path.join(FIXTURE_DIR, "tone.wav"))
				.run();
			const result = await new MkvPropEdit(file).deleteAttachment("name:Doomed").run();
			expect(result.code).to.equal(0);
			expect(identify(file).attachments).to.deep.equal([]);
		});

		it("replaces tags for a track", async () => {
			const file = freshProbe("integ-tags");
			const result = await new MkvPropEdit(file).tags("track:a1", path.join(FIXTURE_DIR, "tags.xml")).run();
			expect(result.code).to.equal(0);
			expect(identify(file).track_tags[0].num_entries).to.equal(1);
		});

		it("removes all tags with an empty filename", async () => {
			const file = freshProbe("integ-tags-remove");
			const result = await new MkvPropEdit(file).tags("all").run();
			expect(result.code).to.equal(0);
			expect(identify(file).track_tags).to.deep.equal([]);
			expect(identify(file).global_tags).to.deep.equal([]);
		});

		it("redirects output to a file", async () => {
			const file = freshProbe("integ-redirect");
			const log = path.join(PROBE_DIR, "integ-redirect.log");
			if (fs.existsSync(log)) {
				fs.unlinkSync(log);
			}
			const result = await new MkvPropEdit(file).redirectOutput(log).edit().set("title", "R").run();
			expect(result.code).to.equal(0);
			expect(fs.existsSync(log)).to.equal(true);
			expect(identify(file).container.properties.title).to.equal("R");
		});

		it("returns exit code 2 for a non-Matroska file (read-only)", async () => {
			const result = await new MkvPropEdit(ORIGINAL_MP4).edit().set("title", "x").run();
			expect(result.code).to.equal(2);
		});

		it("returns exit code 2 for a nonexistent track", async () => {
			const file = freshProbe("integ-badtrack");
			const result = await new MkvPropEdit(file).edit("track:a9").set("language", "eng").run();
			expect(result.code).to.equal(2);
		});
	});
});
