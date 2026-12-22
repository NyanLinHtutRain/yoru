/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import { fileURLToPath } from 'url';
import { dirname, join } from '../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../base/test/common/utils.js';

interface IGitDiffEntry {
	readonly status: string;
	readonly path: string;
}

interface IRegisterEntry {
	readonly file: string;
	readonly why: string;
	readonly phase: string;
}

interface IParsedRegister {
	readonly entries: readonly IRegisterEntry[];
	readonly duplicates: readonly string[];
}

interface IValidationResult {
	readonly duplicates: readonly string[];
	readonly missingFromRegister: readonly string[];
	readonly unchangedInRegister: readonly string[];
	readonly actualUpstreamEdits: readonly string[];
}

const REGISTER_HEADING = '## Upstream edits register';
const GIT_MAX_BUFFER = 16 * 1024 * 1024;

function isYoruOwnedPath(filePath: string): boolean {
	return (
		filePath.startsWith('src/vs/yoru/') ||
		/^extensions\/yoru-[^/]+\//.test(filePath) ||
		filePath.startsWith('docs/') ||
		filePath.startsWith('.kiro/') ||
		filePath === 'LICENSE-YORU.txt' ||
		/^\.github\/workflows\/yoru-[^/]+\.yml$/.test(filePath)
	);
}

function isYoruOwnedNewFile(entry: IGitDiffEntry): boolean {
	return entry.status === 'A' && isYoruOwnedPath(entry.path);
}

function splitMarkdownTableRow(line: string): string[] {
	const trimmed = line.trim();
	const inner = trimmed.replace(/^\|/, '').replace(/\|$/, '');
	const cells: string[] = [];
	let current = '';
	for (let i = 0; i < inner.length; i++) {
		if (inner[i] === '\\' && i + 1 < inner.length && inner[i + 1] === '|') {
			current += '|';
			i++;
		} else if (inner[i] === '|') {
			cells.push(current.trim());
			current = '';
		} else {
			current += inner[i];
		}
	}
	cells.push(current.trim());
	return cells;
}

function stripBackticks(value: string): string {
	const trimmed = value.trim();
	if (trimmed.length >= 2 && trimmed.startsWith('`') && trimmed.endsWith('`')) {
		return trimmed.slice(1, -1).trim();
	}
	return trimmed;
}

function parseUpstreamEditsRegister(markdown: string): IParsedRegister {
	const lines = markdown.split(/\r?\n/);
	const headingIndex = lines.findIndex(line => line.trim() === REGISTER_HEADING);
	if (headingIndex === -1) {
		throw new Error(`Could not find "${REGISTER_HEADING}" section in docs/DEVELOPMENT.md.`);
	}

	const sectionLines: string[] = [];
	for (let i = headingIndex + 1; i < lines.length; i++) {
		if (/^#{1,2}\s/.test(lines[i])) {
			break;
		}
		sectionLines.push(lines[i]);
	}

	let tableStart = -1;
	for (let i = 0; i < sectionLines.length - 1; i++) {
		if (!sectionLines[i].trim().startsWith('|') || !sectionLines[i + 1].trim().startsWith('|')) {
			continue;
		}
		const headers = splitMarkdownTableRow(sectionLines[i]).map(h => h.toLowerCase());
		const separators = splitMarkdownTableRow(sectionLines[i + 1]);
		if (
			headers.length >= 3 &&
			headers[0] === 'upstream file' &&
			headers[1] === 'why' &&
			headers[2] === 'phase' &&
			separators.length >= 3 &&
			separators.every(cell => /^:?-+:?$/.test(cell))
		) {
			tableStart = i + 2;
			break;
		}
	}

	if (tableStart === -1) {
		throw new Error(`Could not find "| Upstream file | Why | Phase |" table under "${REGISTER_HEADING}".`);
	}

	const entries: IRegisterEntry[] = [];
	const seen = new Set<string>();
	const duplicates: string[] = [];

	for (let i = tableStart; i < sectionLines.length; i++) {
		const trimmed = sectionLines[i].trim();
		if (!trimmed.startsWith('|')) {
			break;
		}
		const cells = splitMarkdownTableRow(trimmed);
		if (cells.length < 3) {
			throw new Error(`Malformed row in "${REGISTER_HEADING}": ${trimmed}`);
		}
		const file = stripBackticks(cells[0]);
		const why = cells[1].trim();
		const phase = cells[2].trim();
		if (!file) {
			throw new Error(`Empty file path in "${REGISTER_HEADING}" row: ${trimmed}`);
		}
		if (file.startsWith('./') || file.includes('\\')) {
			throw new Error(`Register path must be a normalized repo-relative POSIX path: ${file}`);
		}
		if (!why) {
			throw new Error(`Missing "Why" description in "${REGISTER_HEADING}" for: ${file}`);
		}
		if (!phase) {
			throw new Error(`Missing "Phase" value in "${REGISTER_HEADING}" for: ${file}`);
		}
		if (seen.has(file)) {
			duplicates.push(file);
		} else {
			seen.add(file);
			entries.push({ file, why, phase });
		}
	}

	return { entries, duplicates };
}

function parseGitDiffNameStatus(rawOutput: string): IGitDiffEntry[] {
	if (!rawOutput) {
		return [];
	}
	const tokens = rawOutput.split('\0');
	const entries: IGitDiffEntry[] = [];
	let i = 0;
	while (i < tokens.length) {
		const status = tokens[i++];
		if (!status) {
			break;
		}
		if (status.startsWith('R') || status.startsWith('C')) {
			const oldPath = tokens[i++];
			const newPath = tokens[i++];
			if (oldPath) {
				entries.push({ status: 'D', path: oldPath });
			}
			if (newPath) {
				entries.push({ status: 'A', path: newPath });
			}
		} else {
			const filePath = tokens[i++];
			if (!filePath) {
				throw new Error(`Unexpected truncated git diff output after status "${status}".`);
			}
			entries.push({ status, path: filePath });
		}
	}
	return entries;
}

function validateUpstreamEdits(diffEntries: readonly IGitDiffEntry[], register: IParsedRegister): IValidationResult {
	const actualSet = new Set<string>();
	for (const entry of diffEntries) {
		if (!isYoruOwnedNewFile(entry)) {
			actualSet.add(entry.path);
		}
	}
	const actualUpstreamEdits = Array.from(actualSet).sort();
	const registeredSet = new Set(register.entries.map(entry => entry.file));

	const missingFromRegister = actualUpstreamEdits.filter(file => !registeredSet.has(file));
	const unchangedInRegister = register.entries
		.map(entry => entry.file)
		.filter(file => !actualSet.has(file))
		.sort();

	return {
		duplicates: [...register.duplicates].sort(),
		missingFromRegister,
		unchangedInRegister,
		actualUpstreamEdits,
	};
}

function formatValidationErrors(result: IValidationResult): string {
	const parts: string[] = [];
	if (result.duplicates.length > 0) {
		parts.push(`Duplicate entries in docs/DEVELOPMENT.md ("${REGISTER_HEADING}"):\n  - ${result.duplicates.join('\n  - ')}`);
	}
	if (result.missingFromRegister.length > 0) {
		parts.push(`Files differing from upstream that are missing from docs/DEVELOPMENT.md ("${REGISTER_HEADING}"):\n  - ${result.missingFromRegister.join('\n  - ')}`);
	}
	if (result.unchangedInRegister.length > 0) {
		parts.push(`Files listed in docs/DEVELOPMENT.md ("${REGISTER_HEADING}") that do not differ from upstream:\n  - ${result.unchangedInRegister.join('\n  - ')}`);
	}
	return parts.join('\n\n');
}

function runGit(repoRoot: string, args: readonly string[]): string {
	return execFileSync('git', args, {
		cwd: repoRoot,
		encoding: 'utf8',
		maxBuffer: GIT_MAX_BUFFER,
		stdio: ['ignore', 'pipe', 'pipe'],
	});
}

function tryRunGit(repoRoot: string, args: readonly string[]): string | undefined {
	try {
		return runGit(repoRoot, args).trim();
	} catch {
		return undefined;
	}
}

function findRepoRoot(): string {
	let current = dirname(fileURLToPath(import.meta.url));
	while (true) {
		if (fs.existsSync(join(current, 'docs', 'DEVELOPMENT.md')) && fs.existsSync(join(current, '.git'))) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) {
			throw new Error('Could not locate YORU repository root containing docs/DEVELOPMENT.md and .git.');
		}
		current = parent;
	}
}

function resolveUpstreamBase(repoRoot: string): string {
	const upstreamCommit =
		tryRunGit(repoRoot, ['rev-parse', '--verify', '--quiet', 'origin/upstream^{commit}']) ||
		tryRunGit(repoRoot, ['rev-parse', '--verify', '--quiet', 'upstream^{commit}']);

	if (!upstreamCommit) {
		throw new Error(
			'Could not resolve upstream branch (tried "origin/upstream" and "upstream"). ' +
			'Fetch it with: git fetch --no-tags --depth=1 origin +refs/heads/upstream:refs/remotes/origin/upstream'
		);
	}

	// In full-history clones, merge-base handles both the --allow-unrelated-histories import merge
	// commit and cases where origin/upstream advances ahead of the current branch.
	// In shallow CI clones (--depth=1), merge-base has no common ancestor, so fall back to the
	// upstream tip tree directly.
	const mergeBase = tryRunGit(repoRoot, ['merge-base', upstreamCommit, 'HEAD']);
	return mergeBase || upstreamCommit;
}

function listDiffEntriesAgainstBase(repoRoot: string, baseRef: string): IGitDiffEntry[] {
	const raw = runGit(repoRoot, ['diff', '--no-renames', '--name-status', '-z', baseRef]);
	return parseGitDiffNameStatus(raw);
}

suite('Upstream edits register', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('matches all files differing from origin/upstream outside YORU-owned paths', () => {
		const repoRoot = findRepoRoot();
		const baseRef = resolveUpstreamBase(repoRoot);
		const diffEntries = listDiffEntriesAgainstBase(repoRoot, baseRef);
		const developmentDoc = fs.readFileSync(join(repoRoot, 'docs', 'DEVELOPMENT.md'), 'utf8');
		const register = parseUpstreamEditsRegister(developmentDoc);
		const result = validateUpstreamEdits(diffEntries, register);

		assert.strictEqual(
			result.duplicates.length + result.missingFromRegister.length + result.unchangedInRegister.length,
			0,
			formatValidationErrors(result)
		);
	});

	suite('parser and validator', () => {
		test('parses valid register entries and ignores subsequent sections', () => {
			const md = [
				'# Development',
				'',
				'## Upstream edits register',
				'| Upstream file | Why | Phase |',
				'|---|---|---|',
				'| `README.md` | YORU README replaces upstream | 0 |',
				'| `.github/dependabot.yml` | Deleted (no workflow toggle \\| keeps CI quiet) | 0 |',
				'',
				'## Another section',
				'| Upstream file | Why | Phase |',
				'|---|---|---|',
				'| `should-be-ignored.ts` | Not part of register | 0 |',
			].join('\r\n');

			const parsed = parseUpstreamEditsRegister(md);
			assert.deepStrictEqual(parsed.duplicates, []);
			assert.deepStrictEqual(parsed.entries, [
				{ file: 'README.md', why: 'YORU README replaces upstream', phase: '0' },
				{ file: '.github/dependabot.yml', why: 'Deleted (no workflow toggle | keeps CI quiet)', phase: '0' },
			]);
		});

		test('detects duplicate register entries', () => {
			const md = [
				'## Upstream edits register',
				'| Upstream file | Why | Phase |',
				'|---|---|---|',
				'| `product.json` | Identity | 0 |',
				'| `product.json` | Duplicate row | 0 |',
			].join('\n');

			const parsed = parseUpstreamEditsRegister(md);
			assert.deepStrictEqual(parsed.duplicates, ['product.json']);
		});

		test('exempts only newly added files in YORU-owned paths', () => {
			const register: IParsedRegister = {
				entries: [
					{ file: 'product.json', why: 'Identity', phase: '0' },
					{ file: '.github/dependabot.yml', why: 'Deleted', phase: '0' },
				],
				duplicates: [],
			};
			const diffs: IGitDiffEntry[] = [
				{ status: 'M', path: 'product.json' },
				{ status: 'D', path: '.github/dependabot.yml' },
				{ status: 'A', path: 'src/vs/yoru/browser/yoru.contribution.ts' },
				{ status: 'A', path: 'extensions/yoru-theme/package.json' },
				{ status: 'A', path: 'docs/DEVELOPMENT.md' },
				{ status: 'A', path: '.kiro/specs/01-platform-fork/tasks.md' },
				{ status: 'A', path: 'LICENSE-YORU.txt' },
				{ status: 'A', path: '.github/workflows/yoru-ci.yml' },
			];

			const result = validateUpstreamEdits(diffs, register);
			assert.deepStrictEqual(result.missingFromRegister, []);
			assert.deepStrictEqual(result.unchangedInRegister, []);
			assert.deepStrictEqual(result.actualUpstreamEdits, ['.github/dependabot.yml', 'product.json']);
		});

		test('flags unregistered upstream edits, new non-YORU files, and stale register rows', () => {
			const register: IParsedRegister = {
				entries: [
					{ file: 'product.json', why: 'Identity', phase: '0' },
					{ file: 'stale/unchanged.ts', why: 'No longer edited', phase: '0' },
				],
				duplicates: [],
			};
			const diffs: IGitDiffEntry[] = [
				{ status: 'M', path: 'product.json' },
				{ status: 'M', path: 'src/vs/base/common/types.ts' },
				{ status: 'A', path: 'src/vs/workbench/unregistered.ts' },
				{ status: 'M', path: 'docs/upstream-file.md' },
			];

			const result = validateUpstreamEdits(diffs, register);
			assert.deepStrictEqual(result.missingFromRegister, [
				'docs/upstream-file.md',
				'src/vs/base/common/types.ts',
				'src/vs/workbench/unregistered.ts',
			]);
			assert.deepStrictEqual(result.unchangedInRegister, ['stale/unchanged.ts']);
		});

		test('parses NUL-delimited git diff output including spaces in filenames', () => {
			const raw = 'M\0product.json\0D\0.github/dependabot.yml\0A\0docs/my file.md\0';
			assert.deepStrictEqual(parseGitDiffNameStatus(raw), [
				{ status: 'M', path: 'product.json' },
				{ status: 'D', path: '.github/dependabot.yml' },
				{ status: 'A', path: 'docs/my file.md' },
			]);
		});
	});

	suite('git history and shallow clone handling', () => {
		function gitCommit(cwd: string, message: string): void {
			runGit(cwd, ['-c', 'user.name=YORU Test', '-c', 'user.email=test@yoru.invalid', '-c', 'commit.gpgsign=false', 'commit', '-m', message]);
		}

		test('handles --allow-unrelated-histories merge, throwaway edits, advancing upstream, and shallow clones', () => {
			const tempDir = fs.mkdtempSync(join(os.tmpdir(), 'yoru-register-test-'));
			try {
				const originDir = join(tempDir, 'origin');
				const shallowDir = join(tempDir, 'shallow');
				fs.mkdirSync(originDir, { recursive: true });

				// 1. Create an upstream branch with unrelated history
				runGit(originDir, ['init', '-b', 'upstream']);
				fs.mkdirSync(join(originDir, 'src'), { recursive: true });
				fs.writeFileSync(join(originDir, 'README.md'), 'Upstream README\n');
				fs.writeFileSync(join(originDir, 'src', 'app.ts'), 'export const v = 1;\n');
				runGit(originDir, ['add', '.']);
				gitCommit(originDir, 'upstream 1.0');

				// 2. Create an unrelated main branch (just like task 1)
				runGit(originDir, ['checkout', '--orphan', 'main']);
				runGit(originDir, ['rm', '-rf', '.']);
				fs.mkdirSync(join(originDir, 'docs'), { recursive: true });
				fs.writeFileSync(join(originDir, 'README.md'), 'YORU README\n');
				fs.writeFileSync(join(originDir, 'docs', 'DEVELOPMENT.md'), [
					'# Development',
					'',
					'## Upstream edits register',
					'| Upstream file | Why | Phase |',
					'|---|---|---|',
					'| `README.md` | YORU README replaces upstream | 0 |',
				].join('\n'));
				runGit(originDir, ['add', '.']);
				gitCommit(originDir, 'docs: baseline');

				// 3. Merge upstream with --allow-unrelated-histories (just like task 2), keeping YORU README
				try {
					runGit(originDir, ['-c', 'user.name=YORU Test', '-c', 'user.email=test@yoru.invalid', '-c', 'commit.gpgsign=false', 'merge', '--allow-unrelated-histories', '--no-commit', 'upstream']);
				} catch {
					// Expected README.md conflict
				}
				fs.writeFileSync(join(originDir, 'README.md'), 'YORU README\n');
				runGit(originDir, ['add', 'README.md']);
				gitCommit(originDir, 'chore: import upstream');

				// Clean state passes against the unrelated-histories merge
				const register = parseUpstreamEditsRegister(fs.readFileSync(join(originDir, 'docs', 'DEVELOPMENT.md'), 'utf8'));
				const cleanBase = resolveUpstreamBase(originDir);
				const cleanResult = validateUpstreamEdits(listDiffEntriesAgainstBase(originDir, cleanBase), register);
				assert.deepStrictEqual(cleanResult.missingFromRegister, []);
				assert.deepStrictEqual(cleanResult.unchangedInRegister, []);

				// Uncommitted throwaway edit to an upstream file fails immediately
				fs.writeFileSync(join(originDir, 'src', 'app.ts'), 'export const v = 2;\n');
				const dirtyResult = validateUpstreamEdits(listDiffEntriesAgainstBase(originDir, cleanBase), register);
				assert.deepStrictEqual(dirtyResult.missingFromRegister, ['src/app.ts']);
				runGit(originDir, ['checkout', '--', 'src/app.ts']);

				// Shallow clone (--depth=1) with shallow fetch of origin/upstream falls back when merge-base is absent
				runGit(tempDir, ['clone', '--no-tags', '--depth=1', '--branch', 'main', `file://${originDir}`, shallowDir]);
				runGit(shallowDir, ['fetch', '--no-tags', '--depth=1', 'origin', '+refs/heads/upstream:refs/remotes/origin/upstream']);
				const shallowBase = resolveUpstreamBase(shallowDir);
				const shallowResult = validateUpstreamEdits(listDiffEntriesAgainstBase(shallowDir, shallowBase), register);
				assert.deepStrictEqual(shallowResult.missingFromRegister, []);
				assert.deepStrictEqual(shallowResult.unchangedInRegister, []);

				// Full-history clone handles upstream advancing ahead of main via merge-base
				runGit(originDir, ['checkout', 'upstream']);
				fs.writeFileSync(join(originDir, 'src', 'app.ts'), 'export const v = 99;\n');
				runGit(originDir, ['add', 'src/app.ts']);
				gitCommit(originDir, 'upstream 2.0');
				runGit(originDir, ['checkout', 'main']);

				const advancedBase = resolveUpstreamBase(originDir);
				const advancedResult = validateUpstreamEdits(listDiffEntriesAgainstBase(originDir, advancedBase), register);
				assert.deepStrictEqual(advancedResult.missingFromRegister, []);
				assert.deepStrictEqual(advancedResult.unchangedInRegister, []);
			} finally {
				fs.rmSync(tempDir, { recursive: true, force: true });
			}
		});
	});
});
