/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { Color } from '../../../base/common/color.js';
import { parse as parseJsonc } from '../../../base/common/json.js';
import { dirname, join } from '../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../base/test/common/utils.js';
import { ColorIdentifier, getColorRegistry, isColorDefaults } from '../../../platform/theme/common/colorRegistry.js';
import { ColorScheme } from '../../../platform/theme/common/theme.js';
import { IColorTheme } from '../../../platform/theme/common/themeService.js';
import '../../../workbench/contrib/scm/common/quickDiff.js';
import {
	YORU_AGENT_STATE_COLOR_IDS,
	YORU_CHROME_COLOR_IDS,
	YORU_COLOR_IDS,
	yoruAgentStateFailed,
	yoruAgentStateFixing,
	yoruAgentStateMerged,
	yoruAgentStateNeedsReview,
	yoruAgentStateQueued,
	yoruAgentStateRunning,
	yoruAgentStateWaitingForCi,
	yoruBrand,
	yoruBrandStrong,
	yoruFocus,
	yoruFrame,
	yoruOnBrand,
	yoruSurface,
} from '../../common/yoruColors.js';

const ALL_SCHEMES: readonly ColorScheme[] = [
	ColorScheme.DARK,
	ColorScheme.LIGHT,
	ColorScheme.HIGH_CONTRAST_DARK,
	ColorScheme.HIGH_CONTRAST_LIGHT,
];

/**
 * Semantic diff, gutter, and diagnostic color IDs registered in Code-OSS.
 * YORU's color IDs must not reuse any of their values.
 */
const VS_CODE_DIFF_AND_DIAGNOSTIC_COLOR_IDS: readonly ColorIdentifier[] = [
	// Diff editor
	'diffEditor.insertedTextBackground',
	'diffEditor.removedTextBackground',
	'diffEditor.insertedLineBackground',
	'diffEditor.removedLineBackground',
	'diffEditor.insertedTextBorder',
	'diffEditor.removedTextBorder',
	// Diff gutter & minimap & overview ruler (from quickDiff.ts)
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
	// Diagnostics
	'editorError.foreground',
	'editorError.border',
	'editorWarning.foreground',
	'editorWarning.border',
	'editorInfo.foreground',
	'editorInfo.border',
	'editorHint.foreground',
	'editorHint.border',
	'problemsErrorIcon.foreground',
	'problemsWarningIcon.foreground',
	'problemsInfoIcon.foreground',
	'errorForeground',
	'list.errorForeground',
	'list.warningForeground',
	'list.invalidItemForeground',
	'minimap.errorHighlight',
	'minimap.warningHighlight',
	'minimap.infoHighlight',
	'activityErrorBadge.background',
	'activityWarningBadge.background',
];

const THEME_DIFF_AND_DIAGNOSTIC_KEYS: readonly string[] = [
	'editorGutter.addedBackground',
	'editorGutter.deletedBackground',
	'editorGutter.modifiedBackground',
	'errorForeground',
	'statusBarItem.errorBackground',
	'statusBarItem.warningBackground',
];

interface IGitContributedColor {
	readonly id: string;
	readonly defaults?: {
		readonly dark?: string;
		readonly light?: string;
		readonly highContrast?: string;
		readonly highContrastLight?: string;
	};
}

function findRepoRoot(): string {
	let current = dirname(fileURLToPath(import.meta.url));
	while (true) {
		if (fs.existsSync(join(current, 'extensions', 'git', 'package.json'))) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) {
			throw new Error('Could not locate repository root containing extensions/git/package.json.');
		}
		current = parent;
	}
}

function createTheme(type: ColorScheme, overrides: ReadonlyMap<ColorIdentifier, Color> = new Map()): IColorTheme {
	const registry = getColorRegistry();
	const theme: IColorTheme = {
		type,
		semanticHighlighting: false,
		getColor(colorId: ColorIdentifier, useDefault = true): Color | undefined {
			const override = overrides.get(colorId);
			if (override) {
				return override;
			}
			return useDefault ? registry.resolveDefaultColor(colorId, theme) : undefined;
		},
		defines(colorId: ColorIdentifier): boolean {
			return overrides.has(colorId);
		},
		getTokenStyleMetadata(): undefined {
			return undefined;
		},
		tokenColorMap: [],
		tokenFontMap: [],
		label: `test-${type}`,
	};
	return theme;
}

function toNormalizedHexRgb(color: Color): string {
	return Color.Format.CSS.formatHex(color).toLowerCase();
}

function toNormalizedHexRgba(color: Color): string {
	return Color.Format.CSS.formatHexA(color, false).toLowerCase();
}

function relativeLuminance(color: Color): number {
	const channel = (value: number): number => {
		const srgb = value / 255;
		return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
	};
	const { r, g, b } = color.rgba;
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: Color, b: Color): number {
	const lumA = relativeLuminance(a);
	const lumB = relativeLuminance(b);
	return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

function collectReservedDiffGitDiagnosticValues(repoRoot: string): Map<string, string[]> {
	const reserved = new Map<string, string[]>();
	const record = (color: Color, source: string): void => {
		for (const key of [toNormalizedHexRgb(color), toNormalizedHexRgba(color)]) {
			const existing = reserved.get(key);
			if (existing) {
				if (!existing.includes(source)) {
					existing.push(source);
				}
			} else {
				reserved.set(key, [source]);
			}
		}
	};

	const registry = getColorRegistry();

	// 1. Registered Code-OSS diff, gutter, and diagnostic colors across all four schemes.
	for (const scheme of ALL_SCHEMES) {
		const theme = createTheme(scheme);
		for (const colorId of VS_CODE_DIFF_AND_DIAGNOSTIC_COLOR_IDS) {
			const resolved = registry.resolveDefaultColor(colorId, theme);
			if (resolved) {
				record(resolved, `${colorId} (${scheme})`);
			}
		}
	}

	// 2. Git decoration colors contributed by extensions/git/package.json.
	const gitPackagePath = join(repoRoot, 'extensions', 'git', 'package.json');
	const gitPackage = JSON.parse(fs.readFileSync(gitPackagePath, 'utf8')) as {
		contributes?: { colors?: IGitContributedColor[] };
	};
	const gitColors = (gitPackage.contributes?.colors ?? []).filter(entry => entry.id.startsWith('gitDecoration.'));
	assert.ok(gitColors.length > 0, 'Expected gitDecoration.* colors in extensions/git/package.json.');

	for (const entry of gitColors) {
		if (!entry.defaults) {
			continue;
		}
		for (const [schemeKey, rawValue] of Object.entries(entry.defaults)) {
			if (typeof rawValue === 'string' && rawValue.startsWith('#')) {
				record(Color.fromHex(rawValue), `${entry.id} (${schemeKey})`);
			}
		}
	}

	// 3. Diff/gutter/diagnostic overrides from VS Code's default themes (Dark Modern, Light Modern, HC).
	for (const themeFile of ['dark_modern.json', 'light_modern.json', 'hc_black.json', 'hc_light.json']) {
		const themePath = join(repoRoot, 'extensions', 'theme-defaults', 'themes', themeFile);
		const parsed = parseJsonc(fs.readFileSync(themePath, 'utf8')) as { colors?: Record<string, string> };
		const colors = parsed.colors ?? {};
		for (const key of THEME_DIFF_AND_DIAGNOSTIC_KEYS) {
			const rawValue = colors[key];
			if (typeof rawValue === 'string' && rawValue.startsWith('#')) {
				record(Color.fromHex(rawValue), `${themeFile}:${key}`);
			}
		}
	}

	return reserved;
}

suite('YORU color registry', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('registers all 6 chrome tokens and 7 agent state colors with all four defaults', () => {
		const expectedChromeIds = [
			'yoru.brand',
			'yoru.brandStrong',
			'yoru.frame',
			'yoru.surface',
			'yoru.onBrand',
			'yoru.focus',
		];
		const expectedStateIds = [
			'yoru.agentState.running',
			'yoru.agentState.waitingForCi',
			'yoru.agentState.fixing',
			'yoru.agentState.needsReview',
			'yoru.agentState.merged',
			'yoru.agentState.failed',
			'yoru.agentState.queued',
		];

		assert.deepStrictEqual(YORU_CHROME_COLOR_IDS, expectedChromeIds);
		assert.deepStrictEqual(YORU_AGENT_STATE_COLOR_IDS, expectedStateIds);
		assert.deepStrictEqual(YORU_COLOR_IDS, [...expectedChromeIds, ...expectedStateIds]);

		const registry = getColorRegistry();
		const contributionsById = new Map(registry.getColors().map(c => [c.id, c]));

		for (const id of YORU_COLOR_IDS) {
			const contribution = contributionsById.get(id);
			assert.ok(contribution, `Expected color "${id}" to be registered in ColorRegistry.`);
			assert.ok(contribution.description.trim().length > 0, `Expected non-empty description for "${id}".`);
			assert.ok(isColorDefaults(contribution.defaults), `Expected ColorDefaults object for "${id}".`);
			assert.notStrictEqual(contribution.defaults.dark, null, `Expected non-null dark default for "${id}".`);
			assert.notStrictEqual(contribution.defaults.light, null, `Expected non-null light default for "${id}".`);
			assert.notStrictEqual(contribution.defaults.hcDark, null, `Expected non-null hcDark default for "${id}".`);
			assert.notStrictEqual(contribution.defaults.hcLight, null, `Expected non-null hcLight default for "${id}".`);

			for (const scheme of ALL_SCHEMES) {
				const resolved = registry.resolveDefaultColor(id, createTheme(scheme));
				assert.ok(resolved instanceof Color, `Expected "${id}" to resolve to a Color for scheme "${scheme}".`);
			}
		}
	});

	test('matches docs/DESIGN-SYSTEM.md dark and light values for chrome tokens', () => {
		const registry = getColorRegistry();
		const darkTheme = createTheme(ColorScheme.DARK);
		const lightTheme = createTheme(ColorScheme.LIGHT);

		const expectedChrome: ReadonlyArray<readonly [ColorIdentifier, string, string]> = [
			[yoruBrand, '#c04000', '#a0360a'],
			[yoruBrandStrong, '#8e2e12', '#7a2610'],
			[yoruFrame, '#2a120c', '#f3e9e2'],
			[yoruSurface, '#1e0e0a', '#fbf6f2'],
			[yoruOnBrand, '#fff4ee', '#ffffff'],
			[yoruFocus, '#e0693a', '#c04000'],
		];

		for (const [id, expectedDark, expectedLight] of expectedChrome) {
			const darkColor = registry.resolveDefaultColor(id, darkTheme);
			const lightColor = registry.resolveDefaultColor(id, lightTheme);
			assert.strictEqual(darkColor && toNormalizedHexRgb(darkColor), expectedDark, `Unexpected dark default for ${id}`);
			assert.strictEqual(lightColor && toNormalizedHexRgb(lightColor), expectedLight, `Unexpected light default for ${id}`);
		}
	});

	test('tracks yoru.brand for yoru.agentState.running, including theme overrides', () => {
		const registry = getColorRegistry();

		for (const scheme of ALL_SCHEMES) {
			const theme = createTheme(scheme);
			const brand = registry.resolveDefaultColor(yoruBrand, theme);
			const running = registry.resolveDefaultColor(yoruAgentStateRunning, theme);
			assert.ok(brand && running);
			assert.strictEqual(toNormalizedHexRgba(running), toNormalizedHexRgba(brand));
		}

		const customBrand = Color.fromHex('#B43808');
		const overriddenTheme = createTheme(ColorScheme.DARK, new Map([[yoruBrand, customBrand]]));
		const runningOverride = registry.resolveDefaultColor(yoruAgentStateRunning, overriddenTheme);
		assert.strictEqual(runningOverride && toNormalizedHexRgb(runningOverride), '#b43808');
	});

	test('assigns distinct colors to all seven agent states in every color scheme', () => {
		const registry = getColorRegistry();
		const stateIds = [
			yoruAgentStateRunning,
			yoruAgentStateWaitingForCi,
			yoruAgentStateFixing,
			yoruAgentStateNeedsReview,
			yoruAgentStateMerged,
			yoruAgentStateFailed,
			yoruAgentStateQueued,
		];

		for (const scheme of ALL_SCHEMES) {
			const theme = createTheme(scheme);
			const seen = new Map<string, ColorIdentifier>();
			for (const id of stateIds) {
				const resolved = registry.resolveDefaultColor(id, theme);
				assert.ok(resolved);
				const hex = toNormalizedHexRgb(resolved);
				assert.strictEqual(
					seen.get(hex),
					undefined,
					`Agent state "${id}" duplicates "${seen.get(hex)}" (${hex}) in scheme "${scheme}".`
				);
				seen.set(hex, id);
			}
		}
	});

	test('reuses no VS Code diff, git decoration, or diagnostic color value', () => {
		const repoRoot = findRepoRoot();
		const reserved = collectReservedDiffGitDiagnosticValues(repoRoot);
		const registry = getColorRegistry();

		const collisions: string[] = [];
		for (const scheme of ALL_SCHEMES) {
			const theme = createTheme(scheme);
			for (const id of YORU_COLOR_IDS) {
				const resolved = registry.resolveDefaultColor(id, theme);
				assert.ok(resolved, `Expected "${id}" to resolve in scheme "${scheme}".`);
				const rgb = toNormalizedHexRgb(resolved);
				const rgba = toNormalizedHexRgba(resolved);
				const hit = reserved.get(rgba) ?? reserved.get(rgb);
				if (hit) {
					collisions.push(`${id} (${scheme}: ${rgb}) clashes with ${hit.join(', ')}`);
				}
			}
		}

		assert.deepStrictEqual(collisions, [], `YORU colors must not reuse diff, git, or diagnostic values:\n${collisions.join('\n')}`);
	});

	test('maintains readable contrast under YORU and standard theme surfaces across all four schemes', () => {
		const registry = getColorRegistry();
		const surfacesByScheme: Record<ColorScheme, readonly Color[]> = {
			[ColorScheme.DARK]: [Color.fromHex('#1E0E0A'), Color.fromHex('#1F1F1F')],
			[ColorScheme.LIGHT]: [Color.fromHex('#FBF6F2'), Color.fromHex('#FFFFFF')],
			[ColorScheme.HIGH_CONTRAST_DARK]: [Color.fromHex('#000000')],
			[ColorScheme.HIGH_CONTRAST_LIGHT]: [Color.fromHex('#FFFFFF')],
		};

		for (const scheme of ALL_SCHEMES) {
			const theme = createTheme(scheme);
			const isHighContrast = scheme === ColorScheme.HIGH_CONTRAST_DARK || scheme === ColorScheme.HIGH_CONTRAST_LIGHT;

			const brand = registry.resolveDefaultColor(yoruBrand, theme)!;
			const onBrand = registry.resolveDefaultColor(yoruOnBrand, theme)!;
			const onBrandContrast = contrastRatio(onBrand, brand);
			const minOnBrand = isHighContrast ? 7.0 : 4.5;
			assert.ok(
				onBrandContrast >= minOnBrand,
				`Expected yoru.onBrand on yoru.brand contrast >= ${minOnBrand} in ${scheme}, got ${onBrandContrast.toFixed(2)}.`
			);

			for (const id of YORU_AGENT_STATE_COLOR_IDS) {
				const color = registry.resolveDefaultColor(id, theme)!;
				// running follows yoru.brand (#C04000 in dark, >3:1 UI component contrast); all other proposed states meet WCAG AA (>=4.5:1).
				const minContrast = isHighContrast ? 7.0 : (id === yoruAgentStateRunning ? 3.0 : 4.5);
				for (const bg of surfacesByScheme[scheme]) {
					const ratio = contrastRatio(color, bg);
					assert.ok(
						ratio >= minContrast,
						`Expected ${id} contrast >= ${minContrast} on ${toNormalizedHexRgb(bg)} in ${scheme}, got ${ratio.toFixed(2)}.`
					);
				}
			}
		}
	});
});
