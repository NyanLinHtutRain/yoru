/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { Color } from '../../../base/common/color.js';
import { dirname, join } from '../../../base/common/path.js';
import { URI } from '../../../base/common/uri.js';
import { mock } from '../../../base/test/common/mock.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../base/test/common/utils.js';
import { IExtensionResourceLoaderService } from '../../../platform/extensionResourceLoader/common/extensionResourceLoader.js';
import { ColorIdentifier, getColorRegistry } from '../../../platform/theme/common/colorRegistry.js';
import { ColorScheme, ThemeTypeSelector } from '../../../platform/theme/common/theme.js';
import { IColorTheme } from '../../../platform/theme/common/themeService.js';
import { ColorThemeData } from '../../../workbench/services/themes/common/colorThemeData.js';
import { ExtensionData } from '../../../workbench/services/themes/common/workbenchThemeService.js';
import {
	YORU_COLOR_IDS,
	yoruBrand,
	yoruBrandStrong,
	yoruFocus,
	yoruFrame,
	yoruOnBrand,
	yoruSurface,
} from '../../common/yoruColors.js';

const CHROME_KEY_TO_TOKEN: Readonly<Record<string, ColorIdentifier>> = {
	'titleBar.activeBackground': yoruFrame,
	'titleBar.inactiveBackground': yoruSurface,
	'activityBar.background': yoruFrame,
	'activityBar.activeBorder': yoruBrand,
	'activityBarTop.activeBorder': yoruBrand,
	'activityBarBadge.background': yoruBrand,
	'activityBarBadge.foreground': yoruOnBrand,
	'sideBar.background': yoruSurface,
	'sideBarSectionHeader.background': yoruSurface,
	'panel.background': yoruSurface,
	'panelTitle.activeBorder': yoruBrand,
	'statusBar.background': yoruFrame,
	'statusBar.inactiveBackground': yoruSurface,
	'statusBar.noFolderBackground': yoruSurface,
	'statusBar.debuggingBackground': yoruBrand,
	'statusBar.debuggingForeground': yoruOnBrand,
	'statusBar.focusBorder': yoruFocus,
	'statusBarItem.focusBorder': yoruFocus,
	'statusBarItem.remoteBackground': yoruBrand,
	'statusBarItem.remoteForeground': yoruOnBrand,
	'statusBarItem.remoteHoverBackground': yoruBrandStrong,
	'statusBarItem.remoteHoverForeground': yoruOnBrand,
	'button.background': yoruBrand,
	'button.foreground': yoruOnBrand,
	'button.hoverBackground': yoruBrandStrong,
	'focusBorder': yoruFocus,
	'editorGroupHeader.tabsBackground': yoruSurface,
	'editorGroupHeader.connectedTabsBackground': yoruFrame,
	'tab.inactiveBackground': yoruSurface,
	'tab.activeBorderTop': yoruBrand,
	'tab.selectedBorderTop': yoruFocus,
	'progressBar.background': yoruBrand,
	'welcomePage.progress.foreground': yoruBrand,
	'textLink.foreground': yoruFocus,
	'textLink.activeForeground': yoruFocus,
};

function findRepoRoot(): string {
	let current = dirname(fileURLToPath(import.meta.url));
	while (true) {
		if (fs.existsSync(join(current, 'extensions', 'yoru-theme', 'package.json'))) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) {
			throw new Error('Could not locate repository root containing extensions/yoru-theme/package.json.');
		}
		current = parent;
	}
}

function createDefaultDarkTheme(): IColorTheme {
	const registry = getColorRegistry();
	const theme: IColorTheme = {
		type: ColorScheme.DARK,
		semanticHighlighting: false,
		getColor(colorId: ColorIdentifier, useDefault = true): Color | undefined {
			return useDefault ? registry.resolveDefaultColor(colorId, theme) : undefined;
		},
		defines(): boolean {
			return false;
		},
		getTokenStyleMetadata(): undefined {
			return undefined;
		},
		tokenColorMap: [],
		tokenFontMap: [],
		label: 'default-dark',
	};
	return theme;
}

function toHexRgb(color: Color): string {
	return Color.Format.CSS.formatHex(color).toLowerCase();
}

async function loadThemeFromDisk(themePath: string, publisher: string, extensionName: string, id: string): Promise<ColorThemeData> {
	const loader = new class extends mock<IExtensionResourceLoaderService>() {
		override async readExtensionResource(uri: URI): Promise<string> {
			return fs.promises.readFile(uri.fsPath, 'utf8');
		}
	}();

	const theme = ColorThemeData.fromExtensionTheme(
		{ id, label: id, uiTheme: ThemeTypeSelector.VS_DARK, path: themePath, _watch: false },
		URI.file(themePath),
		ExtensionData.fromName(publisher, extensionName, true),
	);
	await theme.ensureLoaded(loader);
	return theme;
}

suite('YORU Dark theme', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('manifest contributes YORU Dark with localized label', () => {
		const repoRoot = findRepoRoot();
		const pkg = JSON.parse(fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'package.json'), 'utf8')) as {
			contributes?: {
				themes?: Array<{ id?: string; label?: string; uiTheme?: string; path?: string }>;
			};
		};
		const nls = JSON.parse(fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'package.nls.json'), 'utf8')) as { yoruDarkThemeLabel?: string };

		const entry = pkg.contributes?.themes?.find(theme => theme.id === 'YORU Dark');
		assert.ok(entry, 'Expected YORU Dark contribution in extensions/yoru-theme/package.json.');
		assert.strictEqual(entry.uiTheme, 'vs-dark');
		assert.strictEqual(entry.path, './themes/yoru-dark.json');
		assert.strictEqual(entry.label, '%yoruDarkThemeLabel%');
		assert.strictEqual(nls.yoruDarkThemeLabel, 'YORU Dark');
	});

	test('includes Dark Modern and overrides only mapped chrome keys and YORU color ids', () => {
		const repoRoot = findRepoRoot();
		const themeJson = JSON.parse(
			fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-dark.json'), 'utf8')
		) as {
			name?: string;
			include?: string;
			colors?: Record<string, string>;
			tokenColors?: unknown;
			semanticTokenColors?: unknown;
		};

		assert.strictEqual(themeJson.name, 'YORU Dark');
		assert.strictEqual(themeJson.include, '../../theme-defaults/themes/dark_modern.json');
		assert.strictEqual(themeJson.tokenColors, undefined, 'YORU Dark must inherit tokenColors from Dark Modern.');
		assert.strictEqual(themeJson.semanticTokenColors, undefined, 'YORU Dark must inherit semanticTokenColors from Dark Modern.');

		const colors = themeJson.colors ?? {};
		const expectedKeys = new Set<string>([
			...Object.keys(CHROME_KEY_TO_TOKEN),
			...YORU_COLOR_IDS,
		]);

		assert.deepStrictEqual(
			Object.keys(colors).sort(),
			[...expectedKeys].sort(),
			'YORU Dark must override exactly the documented chrome keys and YORU color ids.'
		);

		const registry = getColorRegistry();
		const darkDefaults = createDefaultDarkTheme();

		for (const [key, tokenId] of Object.entries(CHROME_KEY_TO_TOKEN)) {
			const expectedColor = registry.resolveDefaultColor(tokenId, darkDefaults);
			assert.ok(expectedColor, `Expected dark default for ${tokenId}`);
			assert.strictEqual(
				toHexRgb(Color.fromHex(colors[key])),
				toHexRgb(expectedColor),
				`Theme key "${key}" must match dark token "${tokenId}".`
			);
		}

		for (const yoruId of YORU_COLOR_IDS) {
			const expectedColor = registry.resolveDefaultColor(yoruId, darkDefaults);
			assert.ok(expectedColor, `Expected dark default for ${yoruId}`);
			assert.strictEqual(
				toHexRgb(Color.fromHex(colors[yoruId])),
				toHexRgb(expectedColor),
				`YORU color id "${yoruId}" must match its registered dark default.`
			);
		}
	});

	test('resolves via ColorThemeData and preserves Dark Modern syntax, diff, diagnostic, terminal, and selection colors', async () => {
		const repoRoot = findRepoRoot();
		const yoruDarkPath = join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-dark.json');
		const darkModernPath = join(repoRoot, 'extensions', 'theme-defaults', 'themes', 'dark_modern.json');

		const [yoruDark, darkModern] = await Promise.all([
			loadThemeFromDisk(yoruDarkPath, 'yoru', 'yoru-theme', 'YORU Dark'),
			loadThemeFromDisk(darkModernPath, 'vscode', 'theme-defaults', 'Dark Modern'),
		]);

		assert.strictEqual(yoruDark.semanticHighlighting, darkModern.semanticHighlighting);
		assert.deepStrictEqual(yoruDark.tokenColors, darkModern.tokenColors);
		assert.ok(yoruDark.tokenColors.length > 0, 'Expected syntax token colors inherited from Dark Modern.');

		const preservedKeys = [
			'editor.background',
			'editor.foreground',
			'editor.findMatchBackground',
			'editor.selectionHighlightBackground',
			'editor.inactiveSelectionBackground',
			'editorGutter.addedBackground',
			'editorGutter.deletedBackground',
			'editorGutter.modifiedBackground',
			'errorForeground',
			'terminal.foreground',
			'terminal.tab.activeBorder',
			'terminal.inactiveSelectionBackground',
		];

		for (const key of preservedKeys) {
			assert.strictEqual(
				yoruDark.getColor(key)?.toString(),
				darkModern.getColor(key)?.toString(),
				`Expected "${key}" in YORU Dark to equal Dark Modern.`
			);
		}

		assert.strictEqual(yoruDark.getColor('titleBar.activeBackground')?.toString(), '#2a120c');
		assert.strictEqual(yoruDark.getColor('activityBar.background')?.toString(), '#2a120c');
		assert.strictEqual(yoruDark.getColor('sideBar.background')?.toString(), '#1e0e0a');
		assert.strictEqual(yoruDark.getColor('button.background')?.toString(), '#c04000');
		assert.strictEqual(yoruDark.getColor('focusBorder')?.toString(), '#e0693a');
		assert.strictEqual(yoruDark.getColor('tab.activeBorderTop')?.toString(), '#c04000');
	});
});
