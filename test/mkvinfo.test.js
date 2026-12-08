import { expect } from "chai";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import MkvInfo from "../src/mkvinfo.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const join = (...parts) => path.join(repoRoot, ...parts);

// The real Matroska fixture used for integration tests. The MP4 file in
// test/mkv_original is intentionally never modified.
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
	return candidates.find((c) => c !== "" && fs.existsSync(path.join(c, process.platform === "win32" ? "mkvinfo.exe" : "mkvinfo"))) ?? null;
}

const toolDir = mkvToolNixDir();

describe("MkvInfo", () => {
	describe("buildArgs", () => {
		it("resolves the file path and places it after the options", () => {
			const args = new MkvInfo("video.mkv").buildArgs();
			expect(args).to.deep.equal([join("video.mkv")]);
		});

		it("emits -a / --all", () => {
			expect(new MkvInfo("v.mkv").all().buildArgs()).to.deep.equal(["-a", join("v.mkv")]);
		});

		it("emits -c / --checksums", () => {
			expect(new MkvInfo("v.mkv").checksums().buildArgs()).to.deep.equal(["-c", join("v.mkv")]);
		});

		it("emits -o / --continue", () => {
			expect(new MkvInfo("v.mkv").continue().buildArgs()).to.deep.equal(["-o", join("v.mkv")]);
		});

		it("emits -p / --hex-positions", () => {
			expect(new MkvInfo("v.mkv").hexPositions().buildArgs()).to.deep.equal(["-p", join("v.mkv")]);
		});

		it("emits -P / --positions", () => {
			expect(new MkvInfo("v.mkv").positions().buildArgs()).to.deep.equal(["-P", join("v.mkv")]);
		});

		it("emits -s / --summary", () => {
			expect(new MkvInfo("v.mkv").summary().buildArgs()).to.deep.equal(["-s", join("v.mkv")]);
		});

		it("emits -t / --track-info", () => {
			expect(new MkvInfo("v.mkv").trackInfo().buildArgs()).to.deep.equal(["-t", join("v.mkv")]);
		});

		it("emits -x / --hexdump", () => {
			expect(new MkvInfo("v.mkv").hexdump().buildArgs()).to.deep.equal(["-x", join("v.mkv")]);
		});

		it("emits -X / --full-hexdump", () => {
			expect(new MkvInfo("v.mkv").fullHexdump().buildArgs()).to.deep.equal(["-X", join("v.mkv")]);
		});

		it("emits -z / --size", () => {
			expect(new MkvInfo("v.mkv").size().buildArgs()).to.deep.equal(["-z", join("v.mkv")]);
		});

		it("emits --command-line-charset", () => {
			expect(new MkvInfo("v.mkv").commandLineCharset("UTF-8").buildArgs()).to.deep.equal([
				"--command-line-charset",
				"UTF-8",
				join("v.mkv")
			]);
		});

		it("emits --output-charset", () => {
			expect(new MkvInfo("v.mkv").outputCharset("UTF-8").buildArgs()).to.deep.equal([
				"--output-charset",
				"UTF-8",
				join("v.mkv")
			]);
		});

		it("emits --redirect-output (and the output() alias)", () => {
			expect(new MkvInfo("v.mkv").redirectOutput("out.log").buildArgs()).to.deep.equal([
				"--redirect-output",
				join("out.log"),
				join("v.mkv")
			]);
			expect(new MkvInfo("v.mkv").output("out.log").buildArgs()).to.deep.equal([
				"--redirect-output",
				join("out.log"),
				join("v.mkv")
			]);
		});

		it("emits --no-bom", () => {
			expect(new MkvInfo("v.mkv").noBom().buildArgs()).to.deep.equal(["--no-bom", join("v.mkv")]);
		});

		it("emits --ui-language", () => {
			expect(new MkvInfo("v.mkv").uiLanguage("de").buildArgs()).to.deep.equal(["--ui-language", "de", join("v.mkv")]);
		});

		it("emits --abort-on-warnings", () => {
			expect(new MkvInfo("v.mkv").abortOnWarnings().buildArgs()).to.deep.equal(["--abort-on-warnings", join("v.mkv")]);
		});

		it("emits --debug for each topic", () => {
			expect(new MkvInfo("v.mkv").debug("a").debug("b").buildArgs()).to.deep.equal([
				"--debug",
				"a",
				"--debug",
				"b",
				join("v.mkv")
			]);
		});

		it("emits --engage for each feature", () => {
			expect(new MkvInfo("v.mkv").engage("x").buildArgs()).to.deep.equal(["--engage", "x", join("v.mkv")]);
		});

		it("emits --gui-mode", () => {
			expect(new MkvInfo("v.mkv").guiMode().buildArgs()).to.deep.equal(["--gui-mode", join("v.mkv")]);
		});

		it("emits -v for verbose", () => {
			expect(new MkvInfo("v.mkv").verbose().buildArgs()).to.deep.equal(["-v", join("v.mkv")]);
		});

		it("emits --help", () => {
			expect(new MkvInfo("v.mkv").help().buildArgs()).to.deep.equal(["--help", join("v.mkv")]);
		});

		it("emits --version", () => {
			expect(new MkvInfo("v.mkv").version().buildArgs()).to.deep.equal(["--version", join("v.mkv")]);
		});

		it("emits @options-file references", () => {
			expect(new MkvInfo("v.mkv").optionsFile("opts.json").buildArgs()).to.deep.equal([
				`@${join("opts.json")}`,
				join("v.mkv")
			]);
		});

		it("coerces non-string values to strings", () => {
			expect(new MkvInfo("v.mkv").uiLanguage(123).commandLineCharset(true).buildArgs()).to.deep.equal([
				"--command-line-charset",
				"true",
				"--ui-language",
				"123",
				join("v.mkv")
			]);
		});

		it("emits all options in documented order, with the file path last", () => {
			const args = new MkvInfo("video.mkv")
				.all()
				.checksums()
				.continue()
				.hexPositions()
				.positions()
				.summary()
				.trackInfo()
				.hexdump()
				.fullHexdump()
				.size()
				.commandLineCharset("UTF-8")
				.outputCharset("UTF-8")
				.redirectOutput("out.log")
				.noBom()
				.uiLanguage("de")
				.abortOnWarnings()
				.debug("a")
				.debug("b")
				.engage("x")
				.guiMode()
				.verbose()
				.help()
				.version()
				.optionsFile("opts.json")
				.buildArgs();
			expect(args).to.deep.equal([
				"-a",
				"-c",
				"-o",
				"-p",
				"-P",
				"-s",
				"-t",
				"-x",
				"-X",
				"-z",
				"--command-line-charset",
				"UTF-8",
				"--output-charset",
				"UTF-8",
				"--redirect-output",
				join("out.log"),
				"--no-bom",
				"--ui-language",
				"de",
				"--abort-on-warnings",
				"--debug",
				"a",
				"--debug",
				"b",
				"--engage",
				"x",
				"--gui-mode",
				"-v",
				"--help",
				"--version",
				`@${join("opts.json")}`,
				join("video.mkv")
			]);
		});
	});

	describe("withOptions", () => {
		it("maps supported keys to their fluent methods", () => {
			const m = new MkvInfo("video.mkv").withOptions({
				"ui-language": "en",
				"command-line-charset": "UTF-8",
				"output-charset": "UTF-8",
				"redirect-output": "out.log",
				"no-bom": true
			});
			expect(m.buildArgs()).to.deep.equal([
				"--command-line-charset",
				"UTF-8",
				"--output-charset",
				"UTF-8",
				"--redirect-output",
				join("out.log"),
				"--no-bom",
				"--ui-language",
				"en",
				join("video.mkv")
			]);
		});

		it("throws on unknown option keys", () => {
			expect(() => new MkvInfo("video.mkv").withOptions({ "--no-validation": true })).to.throw(
				"Unknown option: --no-validation"
			);
		});
	});

	describe("getInfoSync", () => {
		it("throws when there are no operations to apply", () => {
			expect(() => new MkvInfo("video.mkv").getInfoSync()).to.throw("No operations to apply");
		});

		it("recognizes terminal options as work", () => {
			expect(new MkvInfo("video.mkv").help().hasTerminalOption()).to.equal(true);
			expect(new MkvInfo("video.mkv").version().hasTerminalOption()).to.equal(true);
			expect(new MkvInfo("video.mkv").optionsFile("o.json").hasTerminalOption()).to.equal(true);
			expect(new MkvInfo("video.mkv").hasTerminalOption()).to.equal(false);
			expect(new MkvInfo("video.mkv").hasAnyWork()).to.equal(false);
			expect(new MkvInfo("video.mkv").trackInfo().hasAnyWork()).to.equal(true);
		});
	});

	describe("chaining", () => {
		it("returns this from all fluent methods", () => {
			const m = new MkvInfo("video.mkv");
			expect(m.all()).to.equal(m);
			expect(m.checksums()).to.equal(m);
			expect(m.continue()).to.equal(m);
			expect(m.hexPositions()).to.equal(m);
			expect(m.positions()).to.equal(m);
			expect(m.summary()).to.equal(m);
			expect(m.trackInfo()).to.equal(m);
			expect(m.hexdump()).to.equal(m);
			expect(m.fullHexdump()).to.equal(m);
			expect(m.size()).to.equal(m);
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

		it("shows version information and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).version().getInfo();
			expect(result.code).to.equal(0);
			expect(result.stdout).to.match(/mkvinfo/);
		});

		it("shows help and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).help().getInfo();
			expect(result.code).to.equal(0);
			expect(result.stdout).to.include("mkvinfo");
		});

		it("shows track info and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).trackInfo().getInfo();
			expect(result.code).to.equal(0);
			expect(result.stdout.length).to.be.greaterThan(0);
		});

		it("shows all elements and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).all().getInfo();
			expect(result.code).to.equal(0);
		});

		it("shows checksums and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).checksums().getInfo();
			expect(result.code).to.equal(0);
		});

		it("continues past verbosity limits and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).continue().getInfo();
			expect(result.code).to.equal(0);
		});

		it("shows hex and decimal positions and exits 0", async () => {
			const hex = await new MkvInfo(PROBE_SRC).hexPositions().getInfo();
			expect(hex.code).to.equal(0);
			const dec = await new MkvInfo(PROBE_SRC).positions().getInfo();
			expect(dec.code).to.equal(0);
		});

		it("shows a summary and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).summary().getInfo();
			expect(result.code).to.equal(0);
		});

		it("shows hex dumps and exits 0", async () => {
			const short = await new MkvInfo(PROBE_SRC).hexdump().getInfo();
			expect(short.code).to.equal(0);
			const full = await new MkvInfo(PROBE_SRC).fullHexdump().getInfo();
			expect(full.code).to.equal(0);
		});

		it("shows sizes and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).size().getInfo();
			expect(result.code).to.equal(0);
		});

		it("shows verbose, GUI-mode output and exits 0", async () => {
			const verbose = await new MkvInfo(PROBE_SRC).verbose().getInfo();
			expect(verbose.code).to.equal(0);
			const gui = await new MkvInfo(PROBE_SRC).guiMode().getInfo();
			expect(gui.code).to.equal(0);
		});

		it("aborts on warnings and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).abortOnWarnings().getInfo();
			expect(result.code).to.equal(0);
		});

		it("lists available UI languages and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).uiLanguage("list").getInfo();
			expect(result.code).to.equal(0);
			expect(result.stdout.length).to.be.greaterThan(0);
		});

		it("lists valid engage features and exits 0", async () => {
			const result = await new MkvInfo(PROBE_SRC).engage("list").getInfo();
			expect(result.code).to.equal(0);
			expect(result.stdout.length).to.be.greaterThan(0);
		});

		it("redirects output to a file", async () => {
			const log = path.join(PROBE_DIR, "integ-redirect.log");
			if (fs.existsSync(log)) {
				fs.unlinkSync(log);
			}
			const result = await new MkvInfo(PROBE_SRC).redirectOutput(log).trackInfo().getInfo();
			expect(result.code).to.equal(0);
			expect(fs.existsSync(log)).to.equal(true);
		});

		it("runs with an options file reference", async () => {
			const opts = path.join(PROBE_DIR, "integ-options.json");
			fs.writeFileSync(opts, `["-t"]`, "utf8");
			const result = await new MkvInfo(PROBE_SRC).optionsFile(opts).getInfo();
			expect(result.code).to.equal(0);
		});

		it("returns exit code 2 for a non-Matroska file (read-only)", async () => {
			const result = await new MkvInfo(ORIGINAL_MP4).trackInfo().getInfo();
			expect(result.code).to.equal(2);
		});
	});
});
