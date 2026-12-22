/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { fileURLToPath } from 'url';
import { Color } from '../../../base/common/color.js';
import { parse as parseJsonc, ParseError } from '../../../base/common/json.js';
import { dirname, join, relative, resolve } from '../../../base/common/path.js';
import { URI } from '../../../base/common/uri.js';
import { mock } from '../../../base/test/common/mock.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../base/test/common/utils.js';
import '../../../editor/common/core/editorColorRegistry.js';
import { DefaultConfiguration } from '../../../platform/configuration/common/configurations.js';
import { Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../platform/configuration/common/configurationRegistry.js';
import { TestConfigurationService } from '../../../platform/configuration/test/common/testConfigurationService.js';
import { IExtensionResourceLoaderService } from '../../../platform/extensionResourceLoader/common/extensionResourceLoader.js';
import { NullLogService } from '../../../platform/log/common/log.js';
import { Registry } from '../../../platform/registry/common/platform.js';
import { ColorIdentifier, DEFAULT_COLOR_CONFIG_VALUE } from '../../../platform/theme/common/colorRegistry.js';
import { ThemeTypeSelector } from '../../../platform/theme/common/theme.js';
import '../../../workbench/contrib/scm/common/quickDiff.js';
import { ansiColorIdentifiers, ansiColorMap, registerColors as registerTerminalAnsiColors } from '../../../workbench/contrib/terminal/common/terminalColorRegistry.js';
import { ColorThemeData } from '../../../workbench/services/themes/common/colorThemeData.js';
import { IHostColorSchemeService } from '../../../workbench/services/themes/common/hostColorSchemeService.js';
import { ThemeConfiguration } from '../../../workbench/services/themes/common/themeConfiguration.js';
import { ExtensionData, ISemanticTokenColorizationSetting, ITextMateThemingRule, ThemeSettings } from '../../../workbench/services/themes/common/workbenchThemeService.js';
import { YORU_COLOR_IDS } from '../../common/yoruColors.js';

const DEFAULT_YORU_THEME_ID = 'YORU Dark';

/**
 * Chrome theme keys documented in docs/DESIGN-SYSTEM.md ("Chrome theme key mapping").
 * YORU Dark and YORU Light may override only these keys plus YORU_COLOR_IDS.
 */
const ALLOWED_CHROME_KEYS: readonly string[] = [
	'titleBar.activeBackground',
	'titleBar.inactiveBackground',
	'activityBar.background',
	'activityBar.activeBorder',
	'activityBarTop.activeBorder',
	'activityBarBadge.background',
	'activityBarBadge.foreground',
	'sideBar.background',
	'sideBarSectionHeader.background',
	'panel.background',
	'panelTitle.activeBorder',
	'statusBar.background',
	'statusBar.inactiveBackground',
	'statusBar.noFolderBackground',
	'statusBar.debuggingBackground',
	'statusBar.debuggingForeground',
	'statusBar.focusBorder',
	'statusBarItem.focusBorder',
	'statusBarItem.remoteBackground',
	'statusBarItem.remoteForeground',
	'statusBarItem.remoteHoverBackground',
	'statusBarItem.remoteHoverForeground',
	'button.background',
	'button.foreground',
	'button.hoverBackground',
	'focusBorder',
	'editorGroupHeader.tabsBackground',
	'editorGroupHeader.connectedTabsBackground',
	'tab.inactiveBackground',
	'tab.activeBorderTop',
	'tab.selectedBorderTop',
	'progressBar.background',
	'welcomePage.progress.foreground',
	'textLink.foreground',
	'textLink.activeForeground',
];

const ALLOWED_OVERRIDE_KEYS: ReadonlySet<string> = new Set<string>([
	...ALLOWED_CHROME_KEYS,
	...YORU_COLOR_IDS,
]);

const DIFF_COLOR_IDS: readonly ColorIdentifier[] = [
	'diffEditor.insertedTextBackground',
	'diffEditor.removedTextBackground',
	'diffEditor.insertedLineBackground',
	'diffEditor.removedLineBackground',
	'diffEditor.insertedTextBorder',
	'diffEditor.removedTextBorder',
	'diffEditorGutter.insertedLineBackground',
	'diffEditorGutter.removedLineBackground',
	'diffEditorOverview.insertedForeground',
	'diffEditorOverview.removedForeground',
	'diffEditor.border',
	'diffEditor.diagonalFill',
	'diffEditor.unchangedCodeBackground',
	'editorGutter.addedBackground',
	'editorGutter.addedSecondaryBackground',
	'editorGutter.modifiedBackground',
	'editorGutter.modifiedSecondaryBackground',
	'editorGutter.deletedBackground',
	'editorGutter.deletedSecondaryBackground',
	'minimapGutter.addedBackground',
	'minimapGutter.modifiedBackground',
	'minimapGutter.deletedBackground',
	'editorOverviewRuler.addedForeground',
	'editorOverviewRuler.modifiedForeground',
	'editorOverviewRuler.deletedForeground',
];

const DIAGNOSTIC_COLOR_IDS: readonly ColorIdentifier[] = [
	'editorError.foreground',
	'editorError.background',
	'editorError.border',
	'editorWarning.foreground',
	'editorWarning.background',
	'editorWarning.border',
	'editorInfo.foreground',
	'editorInfo.background',
	'editorInfo.border',
	'editorHint.foreground',
	'editorHint.border',
	'editorOverviewRuler.errorForeground',
	'editorOverviewRuler.warningForeground',
	'editorOverviewRuler.infoForeground',
	'minimap.errorHighlight',
	'minimap.warningHighlight',
	'minimap.infoHighlight',
	'errorForeground',
	'list.errorForeground',
	'list.warningForeground',
	'list.invalidItemForeground',
	'problemsErrorIcon.foreground',
	'problemsWarningIcon.foreground',
	'problemsInfoIcon.foreground',
	'statusBarItem.errorBackground',
	'statusBarItem.errorForeground',
	'statusBarItem.warningBackground',
	'statusBarItem.warningForeground',
];

const TERMINAL_COLOR_IDS: readonly ColorIdentifier[] = [
	...Object.keys(ansiColorMap),
	'terminal.background',
	'terminal.foreground',
	'terminalCursor.foreground',
	'terminalCursor.background',
	'terminal.selectionBackground',
	'terminal.inactiveSelectionBackground',
	'terminal.selectionForeground',
	'terminal.findMatchBackground',
	'terminal.findMatchBorder',
	'terminal.findMatchHighlightBackground',
	'terminal.findMatchHighlightBorder',
	'terminal.tab.activeBorder',
	'terminalCommandDecoration.defaultBackground',
	'terminalCommandDecoration.successBackground',
	'terminalCommandDecoration.errorBackground',
];

const SELECTION_AND_SEARCH_COLOR_IDS: readonly ColorIdentifier[] = [
	'editor.background',
	'editor.foreground',
	'editor.selectionBackground',
	'editor.selectionForeground',
	'editor.inactiveSelectionBackground',
	'editor.selectionHighlightBackground',
	'editor.selectionHighlightBorder',
	'editor.findMatchBackground',
	'editor.findMatchForeground',
	'editor.findMatchBorder',
	'editor.findMatchHighlightBackground',
	'editor.findMatchHighlightForeground',
	'editor.findMatchHighlightBorder',
	'editor.findRangeHighlightBackground',
	'editor.findRangeHighlightBorder',
	'editor.rangeHighlightBackground',
	'editor.symbolHighlightBackground',
	'editor.hoverHighlightBackground',
	'minimap.findMatchHighlight',
	'minimap.selectionHighlight',
	'minimap.selectionOccurrenceHighlight',
	'searchEditor.findMatchBackground',
	'searchEditor.findMatchBorder',
	'peekViewEditor.matchHighlightBackground',
	'peekViewResult.matchHighlightBackground',
	'selection.background',
];

const SEMANTIC_TOKEN_PROBES: readonly string[] = [
	'newOperator',
	'stringLiteral',
	'customLiteral',
	'numberLiteral',
	'variable',
	'function',
	'class',
	'type',
	'keyword',
	'comment',
	'string',
	'number',
	'property',
	'parameter',
	'enumMember',
];

interface IRawThemeDocument {
	readonly name?: string;
	readonly include?: string;
	readonly colors?: Record<string, string>;
	readonly tokenColors?: ITextMateThemingRule[] | string;
	readonly semanticHighlighting?: boolean;
	readonly semanticTokenColors?: Record<string, ISemanticTokenColorizationSetting | string | boolean>;
	readonly settings?: unknown;
}

interface IResolvedThemeDocument {
	readonly includeChain: string[];
	readonly directColorKeys: string[];
	readonly colors: Record<string, string>;
	readonly tokenColors: ITextMateThemingRule[];
	readonly semanticHighlighting: boolean;
	readonly semanticTokenColors: Record<string, ISemanticTokenColorizationSetting | string | boolean>;
}

interface IThemePairSpec {
	readonly name: string;
	readonly yoruThemePath: string;
	readonly baseThemePath: string;
	readonly uiTheme: ThemeTypeSelector;
	readonly yoruThemeId: string;
	readonly baseThemeId: string;
}

function findRepoRoot(): string {
	let current = dirname(fileURLToPath(import.meta.url));
	while (true) {
		if (
			fs.existsSync(join(current, 'product.json')) &&
			fs.existsSync(join(current, 'extensions', 'yoru-theme', 'package.json')) &&
			fs.existsSync(join(current, 'extensions', 'theme-defaults', 'package.json'))
		) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) {
			throw new Error('Could not locate YORU repository root.');
		}
		current = parent;
	}
}

function parseJsoncFile<T>(filePath: string): T {
	const raw = fs.readFileSync(filePath, 'utf8');
	const errors: ParseError[] = [];
	const parsed = parseJsonc(raw, errors) as T;
	if (errors.length > 0) {
		throw new Error(`Failed to parse JSONC file "${filePath}" (${errors.length} error(s)).`);
	}
	return parsed;
}

function normalizeColorValue(value: string | Color | undefined): string | undefined {
	if (value === undefined) {
		return undefined;
	}
	const color = typeof value === 'string' ? Color.fromHex(value) : value;
	return Color.Format.CSS.formatHexA(color, false).toLowerCase();
}

function resolveThemeDocumentWithIncludes(themePath: string, visited = new Set<string>()): IResolvedThemeDocument {
	const absolutePath = resolve(themePath);
	if (visited.has(absolutePath)) {
		throw new Error(`Circular theme include detected at "${absolutePath}".`);
	}
	visited.add(absolutePath);

	const doc = parseJsoncFile<IRawThemeDocument>(absolutePath);
	if (doc.settings !== undefined) {
		throw new Error(`Unexpected legacy "settings" property in JSON theme "${absolutePath}".`);
	}

	const includeChain: string[] = [];
	const colors: Record<string, string> = {};
	const tokenColors: ITextMateThemingRule[] = [];
	let semanticHighlighting = false;
	const semanticTokenColors: Record<string, ISemanticTokenColorizationSetting | string | boolean> = {};

	if (doc.include) {
		const included = resolveThemeDocumentWithIncludes(join(dirname(absolutePath), doc.include), visited);
		includeChain.push(...included.includeChain);
		Object.assign(colors, included.colors);
		tokenColors.push(...included.tokenColors);
		semanticHighlighting = semanticHighlighting || included.semanticHighlighting;
		Object.assign(semanticTokenColors, included.semanticTokenColors);
	}

	includeChain.push(absolutePath);

	const directColorKeys = Object.keys(doc.colors ?? {});
	if (doc.colors) {
		for (const [key, value] of Object.entries(doc.colors)) {
			if (value === DEFAULT_COLOR_CONFIG_VALUE) {
				delete colors[key];
			} else if (typeof value === 'string') {
				colors[key] = value;
			}
		}
	}

	if (Array.isArray(doc.tokenColors)) {
		tokenColors.push(...doc.tokenColors);
	} else if (typeof doc.tokenColors === 'string') {
		throw new Error(`Unsupported external tokenColors path "${doc.tokenColors}" in "${absolutePath}".`);
	}

	if (doc.semanticHighlighting !== undefined) {
		semanticHighlighting = semanticHighlighting || doc.semanticHighlighting;
	}

	if (doc.semanticTokenColors) {
		for (const [key, value] of Object.entries(doc.semanticTokenColors)) {
			semanticTokenColors[key] = value;
		}
	}

	return {
		includeChain,
		directColorKeys,
		colors,
		tokenColors,
		semanticHighlighting,
		semanticTokenColors,
	};
}

async function loadColorThemeData(
	themePath: string,
	publisher: string,
	extensionName: string,
	id: string,
	uiTheme: ThemeTypeSelector,
): Promise<ColorThemeData> {
	const loader = new class extends mock<IExtensionResourceLoaderService>() {
		override async readExtensionResource(uri: URI): Promise<string> {
			return fs.promises.readFile(uri.fsPath, 'utf8');
		}
	}();

	const theme = ColorThemeData.fromExtensionTheme(
		{ id, label: id, uiTheme, path: themePath, _watch: false },
		URI.file(themePath),
		ExtensionData.fromName(publisher, extensionName, true),
	);
	await theme.ensureLoaded(loader);
	return theme;
}

function readGitDecorationColorIds(repoRoot: string): string[] {
	const gitPackage = parseJsoncFile<{
		contributes?: { colors?: Array<{ id?: string }> };
	}>(join(repoRoot, 'extensions', 'git', 'package.json'));

	const ids = (gitPackage.contributes?.colors ?? [])
		.map(entry => entry.id)
		.filter((id): id is string => typeof id === 'string' && id.startsWith('gitDecoration.'));

	assert.ok(ids.length > 0, 'Expected gitDecoration.* colors in extensions/git/package.json.');
	return ids;
}

function parseDesignSystemChromeKeys(repoRoot: string): string[] {
	const markdown = fs.readFileSync(join(repoRoot, 'docs', 'DESIGN-SYSTEM.md'), 'utf8');
	const lines = markdown.split(/\r?\n/);
	const headingIndex = lines.findIndex(line => line.trim() === '#### Chrome theme key mapping');
	assert.notStrictEqual(headingIndex, -1, 'Could not find "#### Chrome theme key mapping" in docs/DESIGN-SYSTEM.md.');

	const keys: string[] = [];
	let inTable = false;
	for (let i = headingIndex + 1; i < lines.length; i++) {
		const trimmed = lines[i].trim();
		if (/^#{1,4}\s/.test(trimmed)) {
			break;
		}
		if (!trimmed.startsWith('|')) {
			if (inTable) {
				break;
			}
			continue;
		}
		const cells = trimmed
			.replace(/^\|/, '')
			.replace(/\|$/, '')
			.split('|')
			.map(cell => cell.trim());
		if (cells.length < 2) {
			continue;
		}
		if (cells[0].toLowerCase() === 'surface' || cells.every(cell => /^:?-+:?$/.test(cell))) {
			inTable = true;
			continue;
		}
		inTable = true;
		const rawKey = cells[1];
		const key = rawKey.startsWith('`') && rawKey.endsWith('`') ? rawKey.slice(1, -1) : rawKey;
		if (key) {
			keys.push(key);
		}
	}

	assert.ok(keys.length > 0, 'Expected chrome theme keys in docs/DESIGN-SYSTEM.md.');
	return keys;
}

async function verifyThemeLocksStandardColors(
	spec: IThemePairSpec,
	gitDecorationIds: readonly string[],
	allowedOverrideKeys: ReadonlySet<string>,
): Promise<string[]> {
	const violations: string[] = [];

	const yoruResolved = resolveThemeDocumentWithIncludes(spec.yoruThemePath);
	const baseResolved = resolveThemeDocumentWithIncludes(spec.baseThemePath);

	// 1. Disallow direct overrides outside the allowed chrome keys and YORU color IDs.
	for (const key of yoruResolved.directColorKeys) {
		if (!allowedOverrideKeys.has(key)) {
			violations.push(`[${spec.name}] Direct override "${key}" is outside the allowed chrome keys and YORU color IDs.`);
		}
	}

	// 2. Compare every resolved color key outside the allowed override set (catches modified includes or "default" deletions).
	const allResolvedKeys = new Set<string>([
		...Object.keys(yoruResolved.colors),
		...Object.keys(baseResolved.colors),
	]);
	for (const key of [...allResolvedKeys].sort()) {
		if (allowedOverrideKeys.has(key)) {
			continue;
		}
		const yoruVal = normalizeColorValue(yoruResolved.colors[key]);
		const baseVal = normalizeColorValue(baseResolved.colors[key]);
		if (yoruVal !== baseVal) {
			violations.push(
				`[${spec.name}] Resolved non-chrome color "${key}" differs from ${spec.baseThemeId}: ` +
				`got ${yoruVal ?? 'undefined'}, expected ${baseVal ?? 'undefined'}.`
			);
		}
	}

	// 3. Compare resolved syntax token colors and semantic token colors from the full include chain.
	if (yoruResolved.tokenColors.length === 0) {
		violations.push(`[${spec.name}] Resolved theme has no syntax tokenColors.`);
	}
	if (JSON.stringify(yoruResolved.tokenColors) !== JSON.stringify(baseResolved.tokenColors)) {
		violations.push(`[${spec.name}] Resolved syntax tokenColors differ from ${spec.baseThemeId}.`);
	}
	if (yoruResolved.semanticHighlighting !== baseResolved.semanticHighlighting) {
		violations.push(
			`[${spec.name}] semanticHighlighting differs from ${spec.baseThemeId}: ` +
			`got ${yoruResolved.semanticHighlighting}, expected ${baseResolved.semanticHighlighting}.`
		);
	}
	if (JSON.stringify(yoruResolved.semanticTokenColors) !== JSON.stringify(baseResolved.semanticTokenColors)) {
		violations.push(`[${spec.name}] Resolved semanticTokenColors differ from ${spec.baseThemeId}.`);
	}

	// 4. Load both themes through Code-OSS's ColorThemeData and verify every standard color category.
	const [yoruTheme, baseTheme] = await Promise.all([
		loadColorThemeData(spec.yoruThemePath, 'yoru', 'yoru-theme', spec.yoruThemeId, spec.uiTheme),
		loadColorThemeData(spec.baseThemePath, 'vscode', 'theme-defaults', spec.baseThemeId, spec.uiTheme),
	]);

	if (yoruTheme.semanticHighlighting !== baseTheme.semanticHighlighting) {
		violations.push(`[${spec.name}] ColorThemeData.semanticHighlighting differs from ${spec.baseThemeId}.`);
	}
	if (JSON.stringify(yoruTheme.tokenColors) !== JSON.stringify(baseTheme.tokenColors)) {
		violations.push(`[${spec.name}] ColorThemeData.tokenColors differ from ${spec.baseThemeId}.`);
	}
	if (JSON.stringify(yoruTheme.tokenColorMap) !== JSON.stringify(baseTheme.tokenColorMap)) {
		violations.push(`[${spec.name}] ColorThemeData.tokenColorMap differs from ${spec.baseThemeId}.`);
	}
	if (JSON.stringify(yoruTheme.tokenFontMap) !== JSON.stringify(baseTheme.tokenFontMap)) {
		violations.push(`[${spec.name}] ColorThemeData.tokenFontMap differs from ${spec.baseThemeId}.`);
	}

	for (const tokenType of SEMANTIC_TOKEN_PROBES) {
		const yoruStyle = yoruTheme.getTokenStyleMetadata(tokenType, [], 'typescript');
		const baseStyle = baseTheme.getTokenStyleMetadata(tokenType, [], 'typescript');
		if (JSON.stringify(yoruStyle) !== JSON.stringify(baseStyle)) {
			violations.push(
				`[${spec.name}] Semantic token style for "${tokenType}" differs from ${spec.baseThemeId}: ` +
				`got ${JSON.stringify(yoruStyle)}, expected ${JSON.stringify(baseStyle)}.`
			);
		}
	}

	const standardCategories: ReadonlyArray<readonly [string, readonly ColorIdentifier[]]> = [
		['diff', DIFF_COLOR_IDS],
		['git', gitDecorationIds],
		['diagnostic', DIAGNOSTIC_COLOR_IDS],
		['terminal', TERMINAL_COLOR_IDS],
		['selection/search', SELECTION_AND_SEARCH_COLOR_IDS],
	];

	for (const [category, colorIds] of standardCategories) {
		for (const colorId of colorIds) {
			const yoruColor = normalizeColorValue(yoruTheme.getColor(colorId));
			const baseColor = normalizeColorValue(baseTheme.getColor(colorId));
			if (yoruColor !== baseColor) {
				violations.push(
					`[${spec.name}] ${category} color "${colorId}" differs from ${spec.baseThemeId}: ` +
					`got ${yoruColor ?? 'undefined'}, expected ${baseColor ?? 'undefined'}.`
				);
			}
		}
	}

	return violations;
}

suite('YORU theme default and standard color lock', () => {
	const disposables = ensureNoDisposablesAreLeakedInTestSuite();
	const repoRoot = findRepoRoot();
	const gitDecorationIds = readGitDecorationColorIds(repoRoot);

	if (ansiColorIdentifiers.length === 0) {
		registerTerminalAnsiColors();
	}

	const themePairs: readonly IThemePairSpec[] = [
		{
			name: 'YORU Dark',
			yoruThemePath: join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-dark.json'),
			baseThemePath: join(repoRoot, 'extensions', 'theme-defaults', 'themes', 'dark_modern.json'),
			uiTheme: ThemeTypeSelector.VS_DARK,
			yoruThemeId: 'YORU Dark',
			baseThemeId: 'Dark Modern',
		},
		{
			name: 'YORU Light',
			yoruThemePath: join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-light.json'),
			baseThemePath: join(repoRoot, 'extensions', 'theme-defaults', 'themes', 'light_modern.json'),
			uiTheme: ThemeTypeSelector.VS,
			yoruThemeId: 'YORU Light',
			baseThemeId: 'Light Modern',
		},
	];

	test('product.json defaults workbench.colorTheme to YORU Dark and matches the contributed theme ID', async () => {
		const productJson = parseJsoncFile<{
			configurationDefaults?: Record<string, unknown>;
		}>(join(repoRoot, 'product.json'));

		assert.strictEqual(
			productJson.configurationDefaults?.[ThemeSettings.COLOR_THEME],
			DEFAULT_YORU_THEME_ID,
			'product.json must set configurationDefaults["workbench.colorTheme"] to "YORU Dark".'
		);

		const themePkg = parseJsoncFile<{
			contributes?: { themes?: Array<{ id?: string }> };
		}>(join(repoRoot, 'extensions', 'yoru-theme', 'package.json'));
		assert.ok(
			themePkg.contributes?.themes?.some(theme => theme.id === DEFAULT_YORU_THEME_ID),
			`Expected "${DEFAULT_YORU_THEME_ID}" to be contributed by extensions/yoru-theme/package.json.`
		);

		const configurationRegistry = Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration);
		const property = configurationRegistry.getConfigurationProperties()[ThemeSettings.COLOR_THEME];
		assert.ok(property, `Expected ${ThemeSettings.COLOR_THEME} to be registered.`);
		assert.strictEqual(property.default, DEFAULT_YORU_THEME_ID);

		const defaultConfiguration = disposables.add(new DefaultConfiguration(new NullLogService()));
		const model = await defaultConfiguration.initialize();
		const defaultTheme = model.getValue<string>(ThemeSettings.COLOR_THEME);
		assert.strictEqual(defaultTheme, DEFAULT_YORU_THEME_ID);

		const hostColorScheme = new class extends mock<IHostColorSchemeService>() {
			override readonly dark = true;
			override readonly highContrast = false;
		}();

		const defaultThemeConfig = new ThemeConfiguration(
			new TestConfigurationService({
				[ThemeSettings.COLOR_THEME]: defaultTheme,
				[ThemeSettings.DETECT_COLOR_SCHEME]: false,
				[ThemeSettings.DETECT_HC]: false,
			}),
			hostColorScheme,
		);
		assert.strictEqual(defaultThemeConfig.colorTheme, DEFAULT_YORU_THEME_ID);

		const userOverrideConfig = new ThemeConfiguration(
			new TestConfigurationService({
				[ThemeSettings.COLOR_THEME]: 'YORU Light',
				[ThemeSettings.DETECT_COLOR_SCHEME]: false,
				[ThemeSettings.DETECT_HC]: false,
			}),
			hostColorScheme,
		);
		assert.strictEqual(userOverrideConfig.colorTheme, 'YORU Light');
	});

	test('allowed chrome key list matches docs/DESIGN-SYSTEM.md', () => {
		const documentedKeys = parseDesignSystemChromeKeys(repoRoot);
		assert.deepStrictEqual(
			[...ALLOWED_CHROME_KEYS].sort(),
			[...documentedKeys].sort(),
			'ALLOWED_CHROME_KEYS must match the Chrome theme key mapping table in docs/DESIGN-SYSTEM.md.'
		);
	});

	for (const pair of themePairs) {
		test(`${pair.name} preserves all ${pair.baseThemeId} syntax, semantic, diff, git, diagnostic, terminal, and selection colors`, async () => {
			const violations = await verifyThemeLocksStandardColors(pair, gitDecorationIds, ALLOWED_OVERRIDE_KEYS);
			assert.deepStrictEqual(violations, [], `Standard color lock failed for ${pair.name}:\n${violations.join('\n')}`);
		});
	}

	test('color lock detects tampered diff, git, diagnostic, terminal, selection, syntax, semantic, and non-chrome colors', async () => {
		const tempDir = fs.mkdtempSync(join(os.tmpdir(), 'yoru-theme-lock-test-'));
		try {
			const darkBasePath = join(repoRoot, 'extensions', 'theme-defaults', 'themes', 'dark_modern.json');
			const relativeDarkBasePath = relative(tempDir, darkBasePath).replace(/\\/g, '/');
			const originalDark = parseJsoncFile<IRawThemeDocument>(
				join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-dark.json')
			);

			const writeTamperedTheme = (name: string, patch: Partial<IRawThemeDocument>): string => {
				const filePath = join(tempDir, `${name}.json`);
				const merged: Record<string, unknown> = {
					...originalDark,
					include: relativeDarkBasePath,
					...patch,
					colors: {
						...originalDark.colors,
						...(patch.colors ?? {}),
					},
				};
				fs.writeFileSync(filePath, JSON.stringify(merged, null, '\t'));
				return filePath;
			};

			const cases: ReadonlyArray<{ label: string; patch: Partial<IRawThemeDocument>; expectedSubstring: string }> = [
				{
					label: 'diff',
					patch: { colors: { 'diffEditor.insertedTextBackground': '#12345633' } },
					expectedSubstring: 'diffEditor.insertedTextBackground',
				},
				{
					label: 'diff-gutter',
					patch: { colors: { 'editorGutter.addedBackground': '#123456' } },
					expectedSubstring: 'editorGutter.addedBackground',
				},
				{
					label: 'diff-gutter-unset',
					patch: { colors: { 'editorGutter.addedBackground': DEFAULT_COLOR_CONFIG_VALUE } },
					expectedSubstring: 'editorGutter.addedBackground',
				},
				{
					label: 'git',
					patch: { colors: { 'gitDecoration.modifiedResourceForeground': '#123456' } },
					expectedSubstring: 'gitDecoration.modifiedResourceForeground',
				},
				{
					label: 'diagnostic',
					patch: { colors: { 'editorError.foreground': '#123456' } },
					expectedSubstring: 'editorError.foreground',
				},
				{
					label: 'terminal',
					patch: { colors: { 'terminal.ansiRed': '#123456' } },
					expectedSubstring: 'terminal.ansiRed',
				},
				{
					label: 'selection',
					patch: { colors: { 'editor.selectionBackground': '#123456' } },
					expectedSubstring: 'editor.selectionBackground',
				},
				{
					label: 'non-chrome',
					patch: { colors: { 'editor.background': '#101010' } },
					expectedSubstring: 'outside the allowed chrome keys',
				},
				{
					label: 'syntax',
					patch: { tokenColors: [{ scope: 'comment', settings: { foreground: '#123456' } }] },
					expectedSubstring: 'tokenColors',
				},
				{
					label: 'semantic',
					patch: { semanticTokenColors: { newOperator: '#123456' } },
					expectedSubstring: 'semanticTokenColors',
				},
			];

			for (const testCase of cases) {
				const tamperedPath = writeTamperedTheme(testCase.label, testCase.patch);
				const violations = await verifyThemeLocksStandardColors(
					{
						name: `tampered-${testCase.label}`,
						yoruThemePath: tamperedPath,
						baseThemePath: darkBasePath,
						uiTheme: ThemeTypeSelector.VS_DARK,
						yoruThemeId: `tampered-${testCase.label}`,
						baseThemeId: 'Dark Modern',
					},
					gitDecorationIds,
					ALLOWED_OVERRIDE_KEYS,
				);
				assert.ok(
					violations.length > 0,
					`Expected color lock to fail for tampered "${testCase.label}" theme.`
				);
				assert.ok(
					violations.some(v => v.includes(testCase.expectedSubstring)),
					`Expected violation mentioning "${testCase.expectedSubstring}" for "${testCase.label}", got:\n${violations.join('\n')}`
				);
			}
		} finally {
			fs.rmSync(tempDir, { recursive: true, force: true });
		}
	});
});
