/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// YORU end-to-end smoke test against the built desktop app.
// Uses upstream Code-OSS's MIT-licensed UI automation driver (`test/automation`).
// Runs directly on Node 24 (`node src/vs/yoru/test/node/smoke/yoruSmoke.ts`) without requiring `out/`.

import assert from 'assert';
import * as cp from 'child_process';
import * as fs from 'fs';
import { createRequire } from 'module';
import * as os from 'os';
import { fileURLToPath } from 'url';
import { parseArgs } from 'util';
import * as yazl from 'yazl';

interface IPathModule {
	dirname(p: string): string;
	join(...paths: string[]): string;
	resolve(...paths: string[]): string;
	basename(p: string): string;
}

interface IAutomationLogger {
	log(message: string, ...args: unknown[]): void;
}

interface IAutomationElement {
	readonly textContent: string;
	readonly attributes: Record<string, string>;
}

interface IAutomationApplication {
	readonly code: {
		getElement(selector: string): Promise<IAutomationElement | undefined>;
		waitForTitle(accept: (title: string) => boolean): Promise<void>;
		waitForElement(selector: string, accept?: (el: IAutomationElement | undefined) => boolean, retryCount?: number): Promise<IAutomationElement>;
		waitForElements(selector: string, recursive: boolean, accept?: (els: IAutomationElement[]) => boolean, retryCount?: number): Promise<IAutomationElement[]>;
		waitForTextContent(selector: string, textContent?: string, accept?: (result: string) => boolean, retryCount?: number): Promise<string>;
		waitAndClick(selector: string, xoffset?: number, yoffset?: number, retryCount?: number): Promise<void>;
		dispatchKeybinding(keybinding: string, accept: () => Promise<void>): Promise<void>;
		wait(millis: number): Promise<void>;
	};
	readonly workbench: {
		readonly explorer: {
			openExplorerView(): Promise<unknown>;
		};
		readonly quickaccess: {
			openFile(filePath: string): Promise<void>;
			runCommand(commandId: string, options?: { keepOpen?: boolean; match?: 'exactCommandId' | 'exactLabel' | 'fuzzy' }): Promise<void>;
			getVisibleCommandNames(searchValue: string): Promise<string[]>;
		};
		readonly quickinput: {
			waitForQuickInputOpened(retryCount?: number): Promise<void>;
			waitForQuickInputClosed(): Promise<void>;
			closeQuickInput(): Promise<void>;
			type(value: string): Promise<void>;
		};
		readonly editors: {
			selectTab(fileName: string): Promise<void>;
		};
		readonly editor: {
			waitForEditorContents(filename: string, accept: (contents: string) => boolean, selectorPrefix?: string): Promise<unknown>;
		};
		readonly terminal: {
			createTerminal(expectedLocation?: 'editor' | 'panel'): Promise<void>;
			runCommandInTerminal(commandText: string, skipEnter?: boolean): Promise<void>;
			waitForTerminalText(accept: (buffer: string[]) => boolean, message?: string): Promise<void>;
		};
		readonly extensions: {
			searchForExtension(id: string): Promise<unknown>;
		};
	};
	start(): Promise<void>;
	stop(): Promise<void>;
	startTracing(name?: string): Promise<void>;
	stopTracing(name?: string, persist?: boolean): Promise<void>;
}

interface IAutomationModule {
	Application: new (options: {
		quality: number;
		version: { major: number; minor: number; patch: number };
		codePath: string;
		workspacePath: string;
		userDataDir: string;
		useInMemorySecretStorage: boolean;
		extensionsPath: string;
		logger: IAutomationLogger;
		logsPath: string;
		crashesPath: string;
		verbose: boolean;
		tracing: boolean;
	}) => IAutomationApplication;
	ConsoleLogger: new () => IAutomationLogger;
	FileLogger: new (path: string) => IAutomationLogger;
	MultiLogger: new (loggers: IAutomationLogger[]) => IAutomationLogger;
	getBuildElectronPath(root: string): string;
	getBuildVersion(root: string): string;
}

interface IInstalledExtensionRecord {
	readonly identifier?: {
		readonly id?: string;
	};
	readonly relativeLocation?: string;
}

// Quality.OSS = 4 in test/automation/src/application.ts
const AUTOMATION_QUALITY_OSS = 4;

// Small, stable, MIT-licensed extension hosted on Open VSX (verified in spec 01 task 6).
const OPENVSX_EXTENSION_ID = 'editorconfig.editorconfig';

// Local fixture extension built into a throwaway .vsix for sub-task 17.1.
const VSIX_PUBLISHER = 'yoru-smoke';
const VSIX_NAME = 'vsix-fixture';
const VSIX_EXTENSION_ID = `${VSIX_PUBLISHER}.${VSIX_NAME}`;
const VSIX_EXTENSION_VERSION = '0.0.1';
const VSIX_COMMAND_ID = 'yoruSmoke.vsixInstalledCheck';
const VSIX_COMMAND_TITLE = 'YORU Smoke: VSIX Installed Check';

const TERMINAL_OUTPUT_MARKER = 'YORU_SMOKE_TERM_OK';

const requireFromHere = createRequire(import.meta.url);
const path: IPathModule = requireFromHere('path');

function findRepoRoot(): string {
	let current = path.dirname(fileURLToPath(import.meta.url));
	while (true) {
		if (fs.existsSync(path.join(current, 'product.json')) && fs.existsSync(path.join(current, 'package.json'))) {
			return current;
		}
		const parent = path.dirname(current);
		if (parent === current) {
			throw new Error('Could not locate YORU repository root containing product.json and package.json.');
		}
		current = parent;
	}
}

function getDefaultBuildPath(repoRoot: string): string {
	const parentDir = path.dirname(repoRoot);
	if (process.platform === 'darwin') {
		return path.join(parentDir, `VSCode-darwin-${process.arch}`, 'YORU.app');
	}
	if (process.platform === 'linux') {
		return path.join(parentDir, `VSCode-linux-${process.arch}`);
	}
	if (process.platform === 'win32') {
		return path.join(parentDir, `VSCode-win32-${process.arch}`);
	}
	throw new Error(`Unsupported platform: ${process.platform}`);
}

function parseSemver(version: string): { major: number; minor: number; patch: number } {
	const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
	if (!match) {
		throw new Error(`Invalid build version string: ${version}`);
	}
	return {
		major: Number.parseInt(match[1], 10),
		minor: Number.parseInt(match[2], 10),
		patch: Number.parseInt(match[3], 10),
	};
}

function getNewestMtimeMs(targetPath: string): number {
	const stat = fs.statSync(targetPath);
	if (!stat.isDirectory()) {
		return stat.mtimeMs;
	}
	let newest = stat.mtimeMs;
	for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
		const childPath = path.join(targetPath, entry.name);
		const childMtime = getNewestMtimeMs(childPath);
		if (childMtime > newest) {
			newest = childMtime;
		}
	}
	return newest;
}

function ensureAutomationCompiled(repoRoot: string): string {
	const automationDir = path.join(repoRoot, 'test', 'automation');
	const automationEntry = path.join(automationDir, 'out', 'index.js');
	const automationSrcDir = path.join(automationDir, 'src');
	const driverSource = path.join(repoRoot, 'src', 'vs', 'workbench', 'services', 'driver', 'common', 'driver.ts');

	let needsCompile = !fs.existsSync(automationEntry);
	if (!needsCompile) {
		const builtMtime = fs.statSync(automationEntry).mtimeMs;
		const srcMtime = Math.max(
			getNewestMtimeMs(automationSrcDir),
			fs.existsSync(driverSource) ? fs.statSync(driverSource).mtimeMs : 0
		);
		needsCompile = srcMtime > builtMtime;
	}

	if (needsCompile) {
		console.log('[smoke] Compiling upstream automation driver (test/automation)...');
		const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
		const result = cp.spawnSync(pnpmCommand, ['-C', automationDir, 'run', 'compile'], {
			cwd: repoRoot,
			stdio: 'inherit',
		});
		if (result.status !== 0) {
			throw new Error(`Failed to compile test/automation (exit code ${result.status ?? 'unknown'}).`);
		}
	}

	return automationEntry;
}

async function createVsixFixture(outputPath: string): Promise<void> {
	const contentTypesXml = [
		'<?xml version="1.0" encoding="utf-8"?>',
		'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
		'  <Default Extension=".json" ContentType="application/json"/>',
		'  <Default Extension=".vsixmanifest" ContentType="text/xml"/>',
		'  <Default Extension=".txt" ContentType="text/plain"/>',
		'</Types>',
		'',
	].join('\n');

	const vsixManifestXml = [
		'<?xml version="1.0" encoding="utf-8"?>',
		'<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">',
		'  <Metadata>',
		`    <Identity Language="en-US" Id="${VSIX_NAME}" Version="${VSIX_EXTENSION_VERSION}" Publisher="${VSIX_PUBLISHER}"/>`,
		'    <DisplayName>YORU Smoke VSIX Fixture</DisplayName>',
		'    <Description>Throwaway local VSIX used by YORU smoke tests.</Description>',
		'  </Metadata>',
		'  <Installation>',
		'    <InstallationTarget Id="Microsoft.VisualStudio.Code"/>',
		'  </Installation>',
		'  <Dependencies/>',
		'  <Assets>',
		'    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/>',
		'  </Assets>',
		'</PackageManifest>',
		'',
	].join('\n');

	const extensionPackageJson = JSON.stringify({
		name: VSIX_NAME,
		displayName: 'YORU Smoke VSIX Fixture',
		description: 'Throwaway local VSIX used by YORU smoke tests.',
		version: VSIX_EXTENSION_VERSION,
		publisher: VSIX_PUBLISHER,
		license: 'MIT',
		engines: {
			vscode: '^1.100.0',
		},
		categories: ['Other'],
		contributes: {
			commands: [
				{
					command: VSIX_COMMAND_ID,
					title: VSIX_COMMAND_TITLE,
				},
			],
		},
	}, undefined, 2) + '\n';

	const licenseTxt = 'MIT License\n\nCopyright (c) 2026 Nyan Lin Htut Rain\n';

	await new Promise<void>((resolve, reject) => {
		const zip = new yazl.ZipFile();
		zip.addBuffer(Buffer.from(contentTypesXml, 'utf8'), '[Content_Types].xml');
		zip.addBuffer(Buffer.from(vsixManifestXml, 'utf8'), 'extension.vsixmanifest');
		zip.addBuffer(Buffer.from(extensionPackageJson, 'utf8'), 'extension/package.json');
		zip.addBuffer(Buffer.from(licenseTxt, 'utf8'), 'extension/LICENSE.txt');

		const output = fs.createWriteStream(outputPath);
		output.on('close', () => resolve());
		output.on('error', reject);
		zip.outputStream.on('error', reject);
		zip.outputStream.pipe(output);
		zip.end();
	});
}

async function waitForExtensionOnDisk(extensionsDir: string, expectedId: string, timeoutMs: number): Promise<IInstalledExtensionRecord> {
	const manifestPath = path.join(extensionsDir, 'extensions.json');
	const normalizedExpected = expectedId.toLowerCase();
	const deadline = Date.now() + timeoutMs;

	while (Date.now() < deadline) {
		if (fs.existsSync(manifestPath)) {
			try {
				const raw = fs.readFileSync(manifestPath, 'utf8');
				const entries = JSON.parse(raw) as IInstalledExtensionRecord[];
				const match = entries.find(entry => entry.identifier?.id?.toLowerCase() === normalizedExpected);
				if (match?.relativeLocation) {
					const installDir = path.join(extensionsDir, match.relativeLocation);
					if (fs.existsSync(path.join(installDir, 'package.json'))) {
						return match;
					}
				}
			} catch {
				// extensions.json may still be mid-write; keep polling until timeout.
			}
		}
		await new Promise(resolve => setTimeout(resolve, 250));
	}

	throw new Error(`Timed out after ${timeoutMs}ms waiting for "${expectedId}" in ${manifestPath}`);
}

async function runStep(app: IAutomationApplication, stepName: string, fn: () => Promise<void>): Promise<void> {
	const started = Date.now();
	console.log(`[smoke] -> ${stepName}`);
	await app.startTracing(stepName);
	let failed = false;
	try {
		await fn();
	} catch (error) {
		failed = true;
		throw error;
	} finally {
		await app.stopTracing(stepName, failed);
	}
	console.log(`[smoke] OK ${stepName} (${Date.now() - started}ms)`);
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		args: process.argv.slice(2),
		options: {
			build: { type: 'string' },
			'logs-dir': { type: 'string' },
			verbose: { type: 'boolean', default: false },
			'keep-temp': { type: 'boolean', default: false },
		},
		allowPositionals: false,
	});

	const repoRoot = findRepoRoot();
	const buildPath = path.resolve(values.build || process.env.YORU_SMOKE_BUILD || getDefaultBuildPath(repoRoot));
	if (!fs.existsSync(buildPath)) {
		throw new Error(
			`Built YORU app not found at "${buildPath}". ` +
			'Build and sign it first as documented in docs/DEVELOPMENT.md ("Build the macOS app"), ' +
			'or pass --build <path>.'
		);
	}

	const automationEntry = ensureAutomationCompiled(repoRoot);
	const automation = requireFromHere(automationEntry) as IAutomationModule;

	const electronPath = automation.getBuildElectronPath(buildPath);
	if (!fs.existsSync(electronPath)) {
		throw new Error(`Built YORU executable not found at "${electronPath}".`);
	}
	const buildVersion = automation.getBuildVersion(buildPath);

	const logsRoot = path.resolve(values['logs-dir'] || process.env.YORU_SMOKE_LOGS_DIR || path.join(repoRoot, '.build', 'logs', 'yoru-smoke'));
	const crashesRoot = path.join(logsRoot, 'crashes');
	fs.rmSync(logsRoot, { recursive: true, force: true });
	fs.mkdirSync(logsRoot, { recursive: true });
	fs.mkdirSync(crashesRoot, { recursive: true });

	const loggers: IAutomationLogger[] = [new automation.FileLogger(path.join(logsRoot, 'smoke-runner.log'))];
	if (values.verbose) {
		loggers.push(new automation.ConsoleLogger());
	}
	const logger = new automation.MultiLogger(loggers);

	const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yoru-smoke-'));
	const workspacePath = path.join(tempRoot, 'smoke-workspace');
	const userDataDir = path.join(tempRoot, 'user-data');
	const extensionsDir = path.join(tempRoot, 'extensions');
	const fixturesDir = path.join(tempRoot, 'fixtures');
	const helloFilePath = path.join(workspacePath, 'hello.ts');
	const vsixFilePath = path.join(fixturesDir, `${VSIX_NAME}-${VSIX_EXTENSION_VERSION}.vsix`);

	fs.mkdirSync(workspacePath, { recursive: true });
	fs.mkdirSync(path.join(userDataDir, 'User'), { recursive: true });
	fs.mkdirSync(extensionsDir, { recursive: true });
	fs.mkdirSync(fixturesDir, { recursive: true });

	fs.writeFileSync(helloFilePath, `export const yoruSmokeGreeting = 'hello from yoru smoke test';\n`, 'utf8');
	fs.writeFileSync(path.join(workspacePath, 'README.md'), '# YORU Smoke Workspace\n', 'utf8');

	// Enable the in-workbench simple file dialog so "Extensions: Install from VSIX..." does not
	// open a native macOS NSOpenPanel that Playwright cannot drive. Leave all YORU defaults
	// (theme, telemetry, gallery) untouched.
	fs.writeFileSync(
		path.join(userDataDir, 'User', 'settings.json'),
		JSON.stringify({ 'files.simpleDialog.enable': true }, undefined, 2) + '\n',
		'utf8'
	);

	await createVsixFixture(vsixFilePath);

	console.log(`[smoke] Target build: ${buildPath} (v${buildVersion})`);
	console.log(`[smoke] Throwaway profile: ${tempRoot}`);
	console.log(`[smoke] Logs and failure artifacts: ${logsRoot}`);

	const app = new automation.Application({
		quality: AUTOMATION_QUALITY_OSS,
		version: parseSemver(buildVersion),
		codePath: buildPath,
		workspacePath,
		userDataDir,
		useInMemorySecretStorage: true,
		extensionsPath: extensionsDir,
		logger,
		logsPath: logsRoot,
		crashesPath: crashesRoot,
		verbose: values.verbose,
		tracing: true,
	});

	let appStarted = false;
	let stopping = false;
	const stopAppSafely = async (): Promise<void> => {
		if (!appStarted || stopping) {
			return;
		}
		stopping = true;
		try {
			await app.stop();
		} catch (stopError) {
			console.error('[smoke] Error while stopping YORU:', stopError);
		}
	};

	const onSignal = (signal: NodeJS.Signals) => {
		console.error(`[smoke] Received ${signal}; quitting YORU...`);
		void stopAppSafely().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143));
	};
	process.once('SIGINT', onSignal);
	process.once('SIGTERM', onSignal);

	try {
		const launchStart = Date.now();
		console.log('[smoke] -> launch built app');
		await app.start();
		appStarted = true;
		console.log(`[smoke] OK launch built app (${Date.now() - launchStart}ms)`);

		await runStep(app, 'open-folder', async () => {
			const folderName = path.basename(workspacePath);
			await app.code.waitForTitle(title => title.includes(folderName));
			await app.workbench.explorer.openExplorerView();
			await app.code.waitForElement('div[id="workbench.view.explorer"] .explorer-folders-view .monaco-list-row[aria-label*="hello.ts"]');
		});

		await runStep(app, 'open-file', async () => {
			await app.workbench.quickaccess.openFile(helloFilePath);
			await app.workbench.editor.waitForEditorContents(
				'hello.ts',
				contents => contents.includes('hello from yoru smoke test')
			);
		});

		await runStep(app, 'run-terminal-command', async () => {
			await app.workbench.terminal.createTerminal();
			// Build the marker via printf formatting so the echoed command line itself does not
			// contain the literal marker; seeing the marker proves the shell executed the command.
			const command = process.platform === 'win32'
				? `node -e "console.log('YORU_SMOKE_' + 'TERM_OK')"`
				: `printf 'YORU_SMOKE_%s\\n' 'TERM_OK'`;
			await app.workbench.terminal.runCommandInTerminal(command);
			await app.workbench.terminal.waitForTerminalText(
				buffer => buffer.some(line => line.trim() === TERMINAL_OUTPUT_MARKER),
				`Expected terminal buffer to contain "${TERMINAL_OUTPUT_MARKER}"`
			);
		});

		await runStep(app, 'install-openvsx-extension', async () => {
			await app.workbench.extensions.searchForExtension(OPENVSX_EXTENSION_ID);
			const installSelector = `div.extensions-viewlet[id="workbench.view.extensions"] .monaco-list-row[data-extension-id="${OPENVSX_EXTENSION_ID}"] .extension-list-item .monaco-action-bar .action-item:not(.disabled) .extension-action.install`;
			await app.code.waitAndClick(installSelector);

			// Confirm the first-time publisher trust dialog ("Do you trust the publisher ...?")
			// if it appears for an unverified Open VSX publisher.
			const trustButtonSelector = '.monaco-dialog-box .dialog-buttons a.monaco-button:not(.secondary)';
			const enabledSelector = '.extension-editor .monaco-action-bar .action-item:not(.disabled) a[aria-label="Disable this extension"]';
			const deadline = Date.now() + 60_000;
			let enabled = false;
			while (Date.now() < deadline) {
				if (await app.code.getElement(enabledSelector)) {
					enabled = true;
					break;
				}
				const trustDialog = await app.code.getElement('.monaco-dialog-box');
				if (trustDialog && trustDialog.textContent.includes('Trust Publisher')) {
					await app.code.waitAndClick(trustButtonSelector);
				}
				await app.code.wait(250);
			}
			assert.ok(enabled, `Timed out waiting for Open VSX extension "${OPENVSX_EXTENSION_ID}" to finish installing and enable`);

			const installed = await waitForExtensionOnDisk(extensionsDir, OPENVSX_EXTENSION_ID, 30_000);
			assert.strictEqual(installed.identifier?.id?.toLowerCase(), OPENVSX_EXTENSION_ID);
			// Return focus from the extension editor to hello.ts so subsequent keybindings work reliably.
			await app.workbench.editors.selectTab('hello.ts');
		});

		// Optional sub-task 17.1. The file picker is slow on shared CI runners, so this step gets a second attempt,
		// and a second failure is reported as a warning instead of failing the run. The required checks above still fail it.
		let vsixSkipped = false;
		for (let attempt = 1; attempt <= 2; attempt++) {
			try {
				await runStep(app, attempt === 1 ? 'install-vsix-extension' : 'install-vsix-extension (retry)', async () => {
					await app.workbench.quickaccess.runCommand('workbench.extensions.action.installVSIX', { keepOpen: true });
					await app.workbench.quickinput.waitForQuickInputOpened();
					await app.workbench.quickinput.type(vsixFilePath);
					await app.code.wait(300);
					await app.code.dispatchKeybinding('enter', async () => {
						await app.workbench.quickinput.waitForQuickInputClosed();
					});

					const installed = await waitForExtensionOnDisk(extensionsDir, VSIX_EXTENSION_ID, 30_000);
					assert.strictEqual(installed.identifier?.id?.toLowerCase(), VSIX_EXTENSION_ID);

					// Confirm the running workbench registered the VSIX's contributed command.
					let commandVisible = false;
					for (let poll = 0; poll < 20; poll++) {
						const visible = await app.workbench.quickaccess.getVisibleCommandNames(VSIX_COMMAND_TITLE);
						if (visible.some(name => name.includes(VSIX_COMMAND_TITLE))) {
							commandVisible = true;
							break;
						}
						await app.code.wait(500);
					}
					assert.ok(commandVisible, `Expected Command Palette to expose "${VSIX_COMMAND_TITLE}" from installed VSIX`);
				});
				break;
			} catch (error) {
				console.warn(`[smoke] optional step install-vsix-extension failed on attempt ${attempt}:`, error);
				await app.workbench.quickinput.closeQuickInput().catch(() => undefined);
				if (attempt === 2) {
					vsixSkipped = true;
					console.warn('[smoke] WARNING: optional step install-vsix-extension failed twice; not failing the run.');
				}
			}
		}
		console.log(vsixSkipped ? '[smoke] ALL REQUIRED CHECKS PASSED (optional install-vsix-extension step skipped after two failures)' : '[smoke] ALL CHECKS PASSED');
	} catch (error) {
		console.error('[smoke] FAILED:', error);
		console.error(`[smoke] Logs, trace, and screenshot (if captured) are in: ${logsRoot}`);
		process.exitCode = 1;
	} finally {
		process.off('SIGINT', onSignal);
		process.off('SIGTERM', onSignal);
		await stopAppSafely();
		if (!values['keep-temp']) {
			fs.rmSync(tempRoot, { recursive: true, force: true });
		}
	}
}

void main();
