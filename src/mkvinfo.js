import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * A fluent wrapper around the mkvinfo command-line tool.
 *
 * The API mirrors the options documented in docs/mkvinfo.html:
 *
 *   mkvinfo [options] {source-filename}
 *
 * Global options and the source file name are queued on the instance and
 * translated into command-line arguments by buildArgs().
 *
 * @example
 *   new MkvInfo("movie.mkv")
 *     .trackInfo()
 *     .verbose()
 *     .getInfoSync();
 */
export class MkvInfo {
	/**
	 * @param {string} filePath - Path to the Matroska file to inspect.
	 */
	constructor(filePath) {
		this.filePath = path.resolve(filePath);

		// General options.
		this._all = false;
		this._checksums = false;
		this._continue = false;
		this._hexPositions = false;
		this._positions = false;
		this._summary = false;
		this._trackInfo = false;
		this._hexdump = false;
		this._fullHexdump = false;
		this._size = false;

		// Character set options.
		this._commandLineCharset = null;
		this._outputCharset = null;

		// Other options.
		this._redirectOutput = null;
		this._noBom = false;
		this._uiLanguage = null;
		this._abortOnWarnings = false;
		this._debugTopics = [];
		this._engageFeatures = [];
		this._guiMode = false;
		this._verbose = false;
		this._help = false;
		this._version = false;
		this._optionsFiles = [];
	}

	/**
	 * Queue -a / --all: continue processing regardless of the verbosity level
	 * and show all elements.
	 * @returns {this}
	 */
	all() {
		this._all = true;
		return this;
	}

	/**
	 * Queue -c / --checksums: calculate and display the Adler-32 checksum for
	 * each frame (debugging only).
	 * @returns {this}
	 */
	checksums() {
		this._checksums = true;
		return this;
	}

	/**
	 * Queue -o / --continue: continue processing regardless of verbosity level.
	 * @returns {this}
	 */
	continue() {
		this._continue = true;
		return this;
	}

	/**
	 * Queue -p / --hex-positions: show positions of all elements in hexadecimal
	 * regardless of verbosity level.
	 * @returns {this}
	 */
	hexPositions() {
		this._hexPositions = true;
		return this;
	}

	/**
	 * Queue -P / --positions: show positions of all elements in decimal
	 * regardless of verbosity level.
	 * @returns {this}
	 */
	positions() {
		this._positions = true;
		return this;
	}

	/**
	 * Queue -s / --summary: only show a terse summary, not each element.
	 * @returns {this}
	 */
	summary() {
		this._summary = true;
		return this;
	}

	/**
	 * Queue -t / --track-info: show statistics for each track in verbose mode;
	 * also sets the verbosity to 1 if it was at level 0 before.
	 * @returns {this}
	 */
	trackInfo() {
		this._trackInfo = true;
		return this;
	}

	/**
	 * Queue -x / --hexdump: show the first 16 bytes of each frame as a hex dump.
	 * @returns {this}
	 */
	hexdump() {
		this._hexdump = true;
		return this;
	}

	/**
	 * Queue -X / --full-hexdump: show all bytes of each frame as a hex dump.
	 * @returns {this}
	 */
	fullHexdump() {
		this._fullHexdump = true;
		return this;
	}

	/**
	 * Queue -z / --size: show the size of each element including its header.
	 * @returns {this}
	 */
	size() {
		this._size = true;
		return this;
	}

	/**
	 * Queue --command-line-charset {charset}.
	 * @param {string} charset
	 * @returns {this}
	 */
	commandLineCharset(charset) {
		this._commandLineCharset = String(charset);
		return this;
	}

	/**
	 * Queue --output-charset {charset}.
	 * @param {string} charset
	 * @returns {this}
	 */
	outputCharset(charset) {
		this._outputCharset = String(charset);
		return this;
	}

	/**
	 * Queue -r / --redirect-output {file-name}.
	 * @param {string} fileName
	 * @returns {this}
	 */
	redirectOutput(fileName) {
		this._redirectOutput = path.resolve(fileName);
		return this;
	}

	/**
	 * Alias for redirectOutput().
	 * @param {string} fileName
	 * @returns {this}
	 */
	output(fileName) {
		return this.redirectOutput(fileName);
	}

	/**
	 * Queue --no-bom.
	 * @returns {this}
	 */
	noBom() {
		this._noBom = true;
		return this;
	}

	/**
	 * Queue --ui-language {code}.
	 * @param {string} code - Language code (e.g. "de_DE"), or "list" to list available translations.
	 * @returns {this}
	 */
	uiLanguage(code) {
		this._uiLanguage = String(code);
		return this;
	}

	/**
	 * Queue --abort-on-warnings: abort after the first warning (exit code 1).
	 * @returns {this}
	 */
	abortOnWarnings() {
		this._abortOnWarnings = true;
		return this;
	}

	/**
	 * Queue --debug {topic}.
	 * @param {string} topic
	 * @returns {this}
	 */
	debug(topic) {
		this._debugTopics.push(String(topic));
		return this;
	}

	/**
	 * Queue --engage {feature}.
	 * @param {string} feature
	 * @returns {this}
	 */
	engage(feature) {
		this._engageFeatures.push(String(feature));
		return this;
	}

	/**
	 * Queue --gui-mode.
	 * @returns {this}
	 */
	guiMode() {
		this._guiMode = true;
		return this;
	}

	/**
	 * Queue -v / --verbose.
	 * @returns {this}
	 */
	verbose() {
		this._verbose = true;
		return this;
	}

	/**
	 * Queue -h / --help.
	 * @returns {this}
	 */
	help() {
		this._help = true;
		return this;
	}

	/**
	 * Queue -V / --version.
	 * @returns {this}
	 */
	version() {
		this._version = true;
		return this;
	}

	/**
	 * Queue an @options-file reference.
	 * @param {string} fileName - JSON options file (see "Option files" in the mkvmerge(1) man page).
	 * @returns {this}
	 */
	optionsFile(fileName) {
		this._optionsFiles.push(path.resolve(fileName));
		return this;
	}

	/**
	 * Set multiple global options at once.
	 *
	 * @param {object} options - Map of option name to value. Supported keys:
	 *   "ui-language", "command-line-charset", "output-charset",
	 *   "redirect-output", "no-bom".
	 * @returns {this}
	 */
	withOptions(options) {
		for (const [key, value] of Object.entries(options)) {
			switch (key) {
				case "ui-language":
					this.uiLanguage(value);
					break;
				case "command-line-charset":
					this.commandLineCharset(value);
					break;
				case "output-charset":
					this.outputCharset(value);
					break;
				case "redirect-output":
					this.redirectOutput(value);
					break;
				case "no-bom":
					this.noBom();
					break;
				default:
					throw new Error(`Unknown option: ${key}`);
			}
		}
		return this;
	}

	/**
	 * Translate the queued state into mkvinfo command-line arguments in the
	 * documented order: [options] {source-filename}.
	 *
	 * @returns {string[]}
	 */
	buildArgs() {
		const args = [];
		const push = (...rest) => args.push(...rest);

		if (this._all) {
			push("-a");
		}
		if (this._checksums) {
			push("-c");
		}
		if (this._continue) {
			push("-o");
		}
		if (this._hexPositions) {
			push("-p");
		}
		if (this._positions) {
			push("-P");
		}
		if (this._summary) {
			push("-s");
		}
		if (this._trackInfo) {
			push("-t");
		}
		if (this._hexdump) {
			push("-x");
		}
		if (this._fullHexdump) {
			push("-X");
		}
		if (this._size) {
			push("-z");
		}

		if (this._commandLineCharset !== null) {
			push("--command-line-charset", this._commandLineCharset);
		}
		if (this._outputCharset !== null) {
			push("--output-charset", this._outputCharset);
		}
		if (this._redirectOutput !== null) {
			push("--redirect-output", this._redirectOutput);
		}
		if (this._noBom) {
			push("--no-bom");
		}
		if (this._uiLanguage !== null) {
			push("--ui-language", this._uiLanguage);
		}
		if (this._abortOnWarnings) {
			push("--abort-on-warnings");
		}
		for (const topic of this._debugTopics) {
			push("--debug", topic);
		}
		for (const feature of this._engageFeatures) {
			push("--engage", feature);
		}
		if (this._guiMode) {
			push("--gui-mode");
		}
		if (this._verbose) {
			push("-v");
		}
		if (this._help) {
			push("--help");
		}
		if (this._version) {
			push("--version");
		}
		for (const file of this._optionsFiles) {
			push(`@${file}`);
		}

		push(this.filePath);
		return args;
	}

	/**
	 * Run mkvinfo asynchronously and resolve with the exit code and output.
	 * Exit codes per the docs: 0 = success, 1 = at least one warning (processing
	 * continued), 2 = error (processing aborted).
	 *
	 * @returns {Promise<{code: number, stdout: string, stderr: string}>}
	 */
	async getInfo() {
		const { execFile } = await import("node:child_process");
		const binary = findMkvInfo();
		return new Promise((resolve, reject) => {
			execFile(
				binary,
				this.buildArgs(),
				{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024, cwd: path.dirname(this.filePath) },
				(error, stdout, stderr) => {
					if (error && typeof error.code === "string" && !Number.isInteger(error.code)) {
						// Spawn failure (e.g. ENOENT): the binary is missing.
						reject(error);
						return;
					}
					resolve({ code: error ? error.code : 0, stdout, stderr });
				}
			);
		});
	}

	/**
	 * Run mkvinfo synchronously, inheriting stdio.
	 * @throws {Error} If no work was queued or the process fails to start.
	 */
	getInfoSync() {
		this.ensureHasWork();
		const binary = findMkvInfo();
		const args = this.buildArgs();
		try {
			execFileSync(binary, args, { stdio: "inherit", cwd: path.dirname(this.filePath) });
		} catch (error) {
			throw new Error(`MKV info failed: ${error.message}`);
		}
	}

	/**
	 * Whether any option has been queued.
	 * @returns {boolean}
	 */
	hasAnyWork() {
		return (
			this._all ||
			this._checksums ||
			this._continue ||
			this._hexPositions ||
			this._positions ||
			this._summary ||
			this._trackInfo ||
			this._hexdump ||
			this._fullHexdump ||
			this._size ||
			this._commandLineCharset !== null ||
			this._outputCharset !== null ||
			this._redirectOutput !== null ||
			this._noBom ||
			this._uiLanguage !== null ||
			this._abortOnWarnings ||
			this._debugTopics.length > 0 ||
			this._engageFeatures.length > 0 ||
			this._guiMode ||
			this._verbose ||
			this._help ||
			this._version ||
			this._optionsFiles.length > 0
		);
	}

	/**
	 * Whether a terminal option that exits before processing was queued.
	 * @returns {boolean}
	 */
	hasTerminalOption() {
		return this._help || this._version || this._optionsFiles.length > 0;
	}

	ensureHasWork() {
		if (!this.hasAnyWork()) {
			throw new Error("No operations to apply");
		}
	}

	/**
	 * @param {string} filePath
	 * @returns {MkvInfo}
	 */
	static fromFile(filePath) {
		return new MkvInfo(filePath);
	}
}

/**
 * Locate the mkvinfo executable: first on PATH, then the default per-platform
 * install locations.
 * @returns {string}
 */
function findMkvInfo() {
	const fromPath = which("mkvinfo");
	if (fromPath !== null) {
		return fromPath;
	}
	const candidates =
		process.platform === "win32"
			? [
					path.join(process.env["ProgramFiles"] ?? "", "mkvtoolnix", "mkvinfo.exe"),
					path.join(process.env["ProgramFiles(x86)"] ?? "", "mkvtoolnix", "mkvinfo.exe")
				]
			: ["/usr/bin/mkvinfo", "/usr/local/bin/mkvinfo", "/opt/homebrew/bin/mkvinfo"];
	for (const candidate of candidates) {
		if (candidate !== "" && fs.existsSync(candidate)) {
			return candidate;
		}
	}
	return "mkvinfo";
}

/**
 * Minimal PATH search for an executable (honors PATHEXT on Windows).
 * @param {string} name
 * @returns {string|null}
 */
function which(name) {
	const pathEnv = process.env["PATH"] ?? "";
	const exts = process.platform === "win32" ? (process.env["PATHEXT"] ?? ".EXE;.CMD;.BAT;.COM").split(";") : [""];
	for (const dir of pathEnv.split(path.delimiter)) {
		if (dir === "") {
			continue;
		}
		for (const ext of exts) {
			const candidate = path.join(dir, name + ext.toLowerCase());
			if (fs.existsSync(candidate)) {
				return candidate;
			}
		}
	}
	return null;
}

export default MkvInfo;
