import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * A fluent wrapper around the mkvpropedit command-line tool.
 *
 * The API mirrors the options documented in docs/mkvpropedit.html:
 *
 *   mkvpropedit [options] {source-filename} {actions}
 *
 * Global options, the source file name, and the actions are queued on the
 * instance and translated into command-line arguments by buildArgs().
 *
 * @example
 *   new MkvPropEdit("movie.mkv")
 *     .edit()
 *     .set("title", "New Title")
 *     .edit("track:a1")
 *     .set("language", "eng")
 *     .set("flag-default", 0)
 *     .chapters("chapters.txt")
 *     .save();
 */
export class MkvPropEdit {
	/**
	 * @param {string} filePath - Path to the Matroska file to modify.
	 */
	constructor(filePath) {
		this.filePath = path.resolve(filePath);
		/** @type {Array<object>} Ordered queue of actions in call order. */
		this.actions = [];
		/** @type {object|null} The --edit section currently receiving set/add/delete calls. */
		this.currentEdit = null;
		/** @type {object|null} --attachment-* options queued before the next attachment action. */
		this.pendingAttachment = null;

		// General options.
		this._listPropertyNames = false;
		this._parseMode = null;

		// Attachment options.
		this._enableLegacyFontMimeTypes = false;

		// Language options.
		this._disableLanguageIETF = false;
		this._normalizeLanguageIETF = null;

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
	 * Start a new --edit section.
	 *
	 * @param {string} [selector] - One of the edit selectors: "info" (or any
	 *   segment-info alias), "track:n", "track:tN" (t = a/b/s/v), "track:=uid",
	 *   or "track:@number". Omitted for the default segment info section.
	 * @returns {this}
	 */
	edit(selector = null) {
		if (selector !== null && /^(info|segment[_ ]?info)$/i.test(selector)) {
			selector = null;
		}
		const currentEdit = { type: "edit", selector, sets: new Map(), adds: [], deletes: new Set() };
		this.actions.push(currentEdit);
		this.currentEdit = currentEdit;
		return this;
	}

	/**
	 * Alias for edit() with no arguments: start a segment info section.
	 * @returns {this}
	 */
	reset() {
		return this.edit(null);
	}

	/**
	 * The --edit section that receives the next set/add/delete calls.
	 * Starts a segment info section if none is open.
	 * @returns {object}
	 */
	section() {
		if (this.currentEdit === null) {
			this.edit(null);
		}
		return this.currentEdit;
	}

	/**
	 * Queue a --set property=value action for the current edit section.
	 * @param {string} key - Property name (see -l / listPropertyNames()).
	 * @param {string|number|boolean} value - New value.
	 * @returns {this}
	 */
	set(key, value) {
		this.section().sets.set(key, String(value));
		return this;
	}

	/**
	 * Queue an --add property=value action for the current edit section.
	 * @param {string} key - Property name.
	 * @param {string|number} value - Value to add.
	 * @returns {this}
	 */
	add(key, value) {
		this.section().adds.push({ key, value: String(value) });
		return this;
	}

	/**
	 * Queue a --delete property action for the current edit section.
	 * @param {string} key - Property name.
	 * @returns {this}
	 */
	delete(key) {
		this.section().deletes.add(key);
		return this;
	}

	/**
	 * Queue a --tags selector:filename action.
	 *
	 * @param {string} selector - "all", "global", or "track:<edit-selector>".
	 * @param {string} [filename] - XML file with the new tags; empty to delete tags.
	 * @returns {this}
	 */
	tags(selector, filename = "") {
		this.actions.push({ type: "tags", selector, filename });
		return this;
	}

	/**
	 * Queue a --chapters filename action (add or replace chapters).
	 * @param {string} [filename] - Chapters file; empty to remove all chapters.
	 * @returns {this}
	 */
	chapters(filename = "") {
		this.actions.push({ type: "chapters", filename });
		return this;
	}

	/**
	 * Queue a --add-track-statistics-tags action.
	 * @returns {this}
	 */
	addTrackStatisticsTags() {
		this.actions.push({ type: "add-track-statistics-tags" });
		return this;
	}

	/**
	 * Queue a --delete-track-statistics-tags action.
	 * @returns {this}
	 */
	deleteTrackStatisticsTags() {
		this.actions.push({ type: "delete-track-statistics-tags" });
		return this;
	}

	/**
	 * Queue a --add-attachment filename action.
	 * @param {string} filename - Path to the file to add.
	 * @returns {this}
	 */
	addAttachment(filename) {
		return this.attachmentAction("add-attachment", filename);
	}

	/**
	 * Queue a --replace-attachment selector:filename action.
	 * @param {string} selector - Attachment ID number, "=uid", "name:<name>", or "mime-type:<mime-type>".
	 * @param {string} filename - Path to the replacement file.
	 * @returns {this}
	 */
	replaceAttachment(selector, filename) {
		return this.attachmentAction("replace-attachment", `${selector}:${filename}`);
	}

	/**
	 * Queue an --update-attachment selector action.
	 * @param {string} selector - Attachment ID number, "=uid", "name:<name>", or "mime-type:<mime-type>".
	 * @returns {this}
	 */
	updateAttachment(selector) {
		return this.attachmentAction("update-attachment", selector);
	}

	/**
	 * Queue a --delete-attachment selector action.
	 * @param {string} selector - Attachment ID number, "=uid", "name:<name>", or "mime-type:<mime-type>".
	 * @returns {this}
	 */
	deleteAttachment(selector) {
		return this.attachmentAction("delete-attachment", selector);
	}

	attachmentAction(name, payload) {
		const action = { type: name, payload };
		action.attachment = this.pendingAttachment;
		this.pendingAttachment = null;
		this.actions.push(action);
		return this;
	}

	/**
	 * Set --attachment-name for the next attachment action.
	 * @param {string} name - Display name of the attachment.
	 * @returns {this}
	 */
	attachmentName(name) {
		return this.attachmentOption("name", name);
	}

	/**
	 * Set --attachment-mime-type for the next attachment action.
	 * @param {string} mimeType - MIME type of the attachment.
	 * @returns {this}
	 */
	attachmentMimeType(mimeType) {
		return this.attachmentOption("mimeType", mimeType);
	}

	/**
	 * Set --attachment-description for the next attachment action.
	 * @param {string} description - Description of the attachment.
	 * @returns {this}
	 */
	attachmentDescription(description) {
		return this.attachmentOption("description", description);
	}

	/**
	 * Set --attachment-uid for the next attachment action.
	 * @param {number|string} uid - 64-bit UID for the attachment.
	 * @returns {this}
	 */
	attachmentUid(uid) {
		return this.attachmentOption("uid", uid);
	}

	attachmentOption(key, value) {
		if (this.pendingAttachment === null) {
			this.pendingAttachment = {};
		}
		this.pendingAttachment[key] = String(value);
		return this;
	}

	/**
	 * Queue -l / --list-property-names: list all property names and exit.
	 * @returns {this}
	 */
	listPropertyNames() {
		this._listPropertyNames = true;
		return this;
	}

	/**
	 * Queue -p / --parse-mode {fast|full}.
	 * @param {"fast"|"full"} mode
	 * @returns {this}
	 */
	parseMode(mode) {
		this._parseMode = String(mode);
		return this;
	}

	/**
	 * Queue --enable-legacy-font-mime-types.
	 * @returns {this}
	 */
	enableLegacyFontMimeTypes() {
		this._enableLegacyFontMimeTypes = true;
		return this;
	}

	/**
	 * Queue --disable-language-ietf.
	 * @returns {this}
	 */
	disableLanguageIETF() {
		this._disableLanguageIETF = true;
		return this;
	}

	/**
	 * Queue --normalize-language-ietf {canonical|extlang|off}.
	 * @param {"canonical"|"extlang"|"off"} mode
	 * @returns {this}
	 */
	normalizeLanguageIETF(mode) {
		this._normalizeLanguageIETF = String(mode);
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
	 * @param {string} code - Language code (e.g. "de") or name (e.g. "German").
	 * @returns {this}
	 */
	uiLanguage(code) {
		this._uiLanguage = String(code);
		return this;
	}

	/**
	 * Queue --abort-on-warnings.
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
	 * @param {string} fileName - JSON options file (see docs for the format).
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
	 *   "ui-language", "parse-mode", "redirect-output".
	 * @returns {this}
	 */
	withOptions(options) {
		for (const [key, value] of Object.entries(options)) {
			switch (key) {
				case "ui-language":
					this.uiLanguage(value);
					break;
				case "parse-mode":
					this.parseMode(value);
					break;
				case "redirect-output":
					this.redirectOutput(value);
					break;
				default:
					throw new Error(`Unknown option: ${key}`);
			}
		}
		return this;
	}

	/**
	 * Translate the queued state into mkvpropedit command-line arguments in
	 * the documented order: [options] {source-filename} {actions}.
	 *
	 * @returns {string[]}
	 */
	buildArgs() {
		const args = [];
		const push = (...rest) => args.push(...rest);

		// General options.
		if (this._listPropertyNames) {
			push("--list-property-names");
		}
		if (this._parseMode !== null) {
			push("--parse-mode", this._parseMode);
		}

		// Attachment options.
		if (this._enableLegacyFontMimeTypes) {
			push("--enable-legacy-font-mime-types");
		}

		// Language options.
		if (this._disableLanguageIETF) {
			push("--disable-language-ietf");
		}
		if (this._normalizeLanguageIETF !== null) {
			push("--normalize-language-ietf", this._normalizeLanguageIETF);
		}

		// Character set options.
		if (this._commandLineCharset !== null) {
			push("--command-line-charset", this._commandLineCharset);
		}
		if (this._outputCharset !== null) {
			push("--output-charset", this._outputCharset);
		}

		// Other options.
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

		// Source file name, then the actions in the order they were queued.
		push(this.filePath);
		let lastEdit = null;
		for (const action of this.actions) {
			switch (action.type) {
				case "edit": {
					if (action.sets.size === 0 && action.adds.length === 0 && action.deletes.size === 0) {
						break;
					}
					if (action.selector !== lastEdit) {
						if (action.selector !== null) {
							push("--edit", action.selector);
						}
						lastEdit = action.selector;
					}
					for (const [key, value] of action.sets) {
						push("--set", `${key}=${value}`);
					}
					for (const { key, value } of action.adds) {
						push("--add", `${key}=${value}`);
					}
					for (const key of action.deletes) {
						push("--delete", key);
					}
					break;
				}
				case "tags":
					push("--tags", `${action.selector}:${action.filename}`);
					break;
				case "chapters":
					push("--chapters", action.filename);
					break;
				case "add-track-statistics-tags":
					push("--add-track-statistics-tags");
					break;
				case "delete-track-statistics-tags":
					push("--delete-track-statistics-tags");
					break;
				case "add-attachment":
					this.pushAttachmentOptions(action, push);
					push("--add-attachment", action.payload);
					break;
				case "replace-attachment":
					this.pushAttachmentOptions(action, push);
					push("--replace-attachment", action.payload);
					break;
				case "update-attachment":
					this.pushAttachmentOptions(action, push);
					push("--update-attachment", action.payload);
					break;
				case "delete-attachment":
					this.pushAttachmentOptions(action, push);
					push("--delete-attachment", action.payload);
					break;
				default:
					throw new Error(`Unknown action type: ${action.type}`);
			}
		}
		return args;
	}

	pushAttachmentOptions(action, push) {
		const attachment = action.attachment;
		if (attachment === null || attachment === undefined) {
			return;
		}
		if (attachment.name !== undefined) {
			push("--attachment-name", attachment.name);
		}
		if (attachment.mimeType !== undefined) {
			push("--attachment-mime-type", attachment.mimeType);
		}
		if (attachment.description !== undefined) {
			push("--attachment-description", attachment.description);
		}
		if (attachment.uid !== undefined) {
			push("--attachment-uid", attachment.uid);
		}
	}

	/**
	 * Run mkvpropedit asynchronously and resolve with the exit code and
	 * output. Exit codes per the docs: 0 = success, 1 = at least one warning
	 * (processing continued), 2 = error (processing aborted).
	 *
	 * @returns {Promise<{code: number, stdout: string, stderr: string}>}
	 */
	async run() {
		const { execFile } = await import("node:child_process");
		const binary = findMkvPropEdit();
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
	 * Run mkvpropedit synchronously, inheriting stdio.
	 * @throws {Error} If no operations were queued or the process fails to start.
	 */
	save() {
		this.ensureHasWork();
		const binary = findMkvPropEdit();
		const args = this.buildArgs();
		try {
			execFileSync(binary, args, { stdio: "inherit", cwd: path.dirname(this.filePath) });
		} catch (error) {
			throw new Error(`MKV property edit failed: ${error.message}`);
		}
	}

	/**
	 * Whether any action (edit with properties, tags, chapters, statistics
	 * tags, or attachment operation) has been queued.
	 * @returns {boolean}
	 */
	hasAnyActions() {
		return this.actions.some((action) => {
			if (action.type === "edit") {
				return action.sets.size > 0 || action.adds.length > 0 || action.deletes.size > 0;
			}
			return true;
		});
	}

	/**
	 * Whether a terminal option that exits before processing was queued.
	 * @returns {boolean}
	 */
	hasTerminalOption() {
		return this._listPropertyNames || this._help || this._version || this._optionsFiles.length > 0;
	}

	ensureHasWork() {
		if (!this.hasAnyActions() && !this.hasTerminalOption()) {
			throw new Error("No operations to apply");
		}
	}

	/**
	 * @param {string} filePath
	 * @returns {MkvPropEdit}
	 */
	static fromFile(filePath) {
		return new MkvPropEdit(filePath);
	}
}

/**
 * Locate the mkvpropedit executable: first on PATH, then the default
 * per-platform install locations.
 * @returns {string}
 */
function findMkvPropEdit() {
	const fromPath = which("mkvpropedit");
	if (fromPath !== null) {
		return fromPath;
	}
	const candidates =
		process.platform === "win32"
			? [
					path.join(process.env["ProgramFiles"] ?? "", "mkvtoolnix", "mkvpropedit.exe"),
					path.join(process.env["ProgramFiles(x86)"] ?? "", "mkvtoolnix", "mkvpropedit.exe")
				]
			: ["/usr/bin/mkvpropedit", "/usr/local/bin/mkvpropedit", "/opt/homebrew/bin/mkvpropedit"];
	for (const candidate of candidates) {
		if (candidate !== "" && fs.existsSync(candidate)) {
			return candidate;
		}
	}
	return "mkvpropedit";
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

export default MkvPropEdit;
