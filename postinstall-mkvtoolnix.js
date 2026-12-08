#!/usr/bin/env node

import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// On Windows the mkvtoolnix binaries are installed to C:\Program Files\mkvtoolnix,
// which is not on PATH by default, so we append it to the User PATH after install.
// On macOS (brew) and Linux (apt) the binaries land in directories that are already
// on PATH (/opt/homebrew/bin, /usr/local/bin, /usr/bin), so no PATH change is needed.
function addToWindowsUserPath() {
	const candidates = [
		path.join(process.env["ProgramFiles"] || "C:\\Program Files", "mkvtoolnix"),
		path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "mkvtoolnix")
	];
	const dir = candidates.find((candidate) => fs.existsSync(path.join(candidate, "mkvpropedit.exe")));
	if (!dir) {
		console.warn("mkvtoolnix install directory not found; skipping PATH update.");
		return;
	}

	// We append to the *User* PATH rather than the System (Machine) PATH: the user
	// scope does not require administrator elevation, which a postinstall script does
	// not have by default. PowerShell's [Environment] API is used instead of `setx`
	// because `setx` truncates PATH at 1024 characters.
	const script = `
		$dir = $env:MKVTOOLNIX_DIR;
		$current = [Environment]::GetEnvironmentVariable('Path', 'User');
		$parts = if ($current) { [string[]]($current -split ';' | Where-Object { $_.Trim() -ne '' }) } else { @() };
		if ($parts -notcontains $dir) {
			$newPath = if ($parts.Count -gt 0) { ($parts -join ';') + ';' + $dir } else { $dir };
			[Environment]::SetEnvironmentVariable('Path', $newPath, 'User');
			Write-Host "Added to the User PATH: $dir";
		} else {
			Write-Host "Already in the User PATH: $dir";
		}
	`;
	execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], {
		stdio: "inherit",
		env: { ...process.env, MKVTOOLNIX_DIR: dir }
	});
	console.log("Open a new terminal for the PATH change to take effect.");
}

try {
	if (os.platform() === "win32") {
		execSync("winget install --accept-source-agreements --accept-package-agreements MoritzBunkus.MKVToolNix", {
			stdio: "inherit"
		});
		try {
			addToWindowsUserPath();
		} catch (pathError) {
			console.warn(`PATH update failed (mkvtoolnix is still installed): ${pathError.message}`);
		}
	} else if (os.platform() === "darwin") {
		execSync("brew install mkvtoolnix", { stdio: "inherit" });
	} else if (os.platform() === "linux") {
		execSync("apt-get update && apt-get install -y mkvtoolnix", { stdio: "inherit" });
	} else {
		console.error("Unsupported platform");
	}
} catch (error) {
	console.error(`\nInstallation failed: ${error.message}`);
	process.exit(1);
}
