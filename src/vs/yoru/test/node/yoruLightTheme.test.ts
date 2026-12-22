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

function createDefaultLightTheme(): IColorTheme {
	const registry = getColorRegistry();
	const theme: IColorTheme = {
		type: ColorScheme.LIGHT,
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
		label: 'default-light',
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
		{ id, label: id, uiTheme: ThemeTypeSelector.VS, path: themePath, _watch: false },
		URI.file(themePath),
		ExtensionData.fromName(publisher, extensionName, true),
	);
	await theme.ensureLoaded(loader);
	return theme;
}

suite('YORU Light theme', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('manifest contributes YORU Light with localized label', () => {
		const repoRoot = findRepoRoot();
		const pkg = JSON.parse(fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'package.json'), 'utf8')) as {
			contributes?: {
				themes?: Array<{ id?: string; label?: string; uiTheme?: string; path?: string }>;
			};
		};
		const nls = JSON.parse(fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'package.nls.json'), 'utf8')) as { yoruLightThemeLabel?: string };

		const entry = pkg.contributes?.themes?.find(theme => theme.id === 'YORU Light');
		assert.ok(entry, 'Expected YORU Light contribution in extensions/yoru-theme/package.json.');
		assert.strictEqual(entry.uiTheme, 'vs');
		assert.strictEqual(entry.path, './themes/yoru-light.json');
		assert.strictEqual(entry.label, '%yoruLightThemeLabel%');
		assert.strictEqual(nls.yoruLightThemeLabel, 'YORU Light');
	});

	test('includes Light Modern and overrides only mapped chrome keys and YORU color ids', () => {
		const repoRoot = findRepoRoot();
		const themeJson = JSON.parse(
			fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-light.json'), 'utf8')
		) as {
			name?: string;
			include?: string;
			colors?: Record<string, string>;
			tokenColors?: unknown;
			semanticTokenColors?: unknown;
		};

		assert.strictEqual(themeJson.name, 'YORU Light');
		assert.strictEqual(themeJson.include, '../../theme-defaults/themes/light_modern.json');
		assert.strictEqual(themeJson.tokenColors, undefined, 'YORU Light must inherit tokenColors from Light Modern.');
		assert.strictEqual(themeJson.semanticTokenColors, undefined, 'YORU Light must inherit semanticTokenColors from Light Modern.');

		const colors = themeJson.colors ?? {};
		const expectedKeys = new Set<string>([
			...Object.keys(CHROME_KEY_TO_TOKEN),
			...YORU_COLOR_IDS,
		]);

		assert.deepStrictEqual(
			Object.keys(colors).sort(),
			[...expectedKeys].sort(),
			'YORU Light must override exactly the documented chrome keys and YORU color ids.'
		);

		const registry = getColorRegistry();
		const lightDefaults = createDefaultLightTheme();

		for (const [key, tokenId] of Object.entries(CHROME_KEY_TO_TOKEN)) {
			const expectedColor = registry.resolveDefaultColor(tokenId, lightDefaults);
			assert.ok(expectedColor, `Expected light default for ${tokenId}`);
			assert.strictEqual(
				toHexRgb(Color.fromHex(colors[key])),
				toHexRgb(expectedColor),
				`Theme key "${key}" must match light token "${tokenId}".`
			);
		}

		for (const yoruId of YORU_COLOR_IDS) {
			const expectedColor = registry.resolveDefaultColor(yoruId, lightDefaults);
			assert.ok(expectedColor, `Expected light default for ${yoruId}`);
			assert.strictEqual(
				toHexRgb(Color.fromHex(colors[yoruId])),
				toHexRgb(expectedColor),
				`YORU color id "${yoruId}" must match its registered light default.`
			);
		}
	});

	test('matches the exact key set of YORU Dark', () => {
		const repoRoot = findRepoRoot();
		const darkJson = JSON.parse(
			fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-dark.json'), 'utf8')
		) as { colors?: Record<string, string> };
		const lightJson = JSON.parse(
			fs.readFileSync(join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-light.json'), 'utf8')
		) as { colors?: Record<string, string> };

		assert.deepStrictEqual(
			Object.keys(lightJson.colors ?? {}).sort(),
			Object.keys(darkJson.colors ?? {}).sort(),
			'YORU Light must override the exact same key set as YORU Dark.'
		);
	});

	test('resolves via ColorThemeData and preserves Light Modern syntax, diff, diagnostic, terminal, and selection colors', async () => {
		const repoRoot = findRepoRoot();
		const yoruLightPath = join(repoRoot, 'extensions', 'yoru-theme', 'themes', 'yoru-light.json');
		const lightModernPath = join(repoRoot, 'extensions', 'theme-defaults', 'themes', 'light_modern.json');

		const [yoruLight, lightModern] = await Promise.all([
			loadThemeFromDisk(yoruLightPath, 'yoru', 'yoru-theme', 'YORU Light'),
			loadThemeFromDisk(lightModernPath, 'vscode', 'theme-defaults', 'Light Modern'),
		]);

		assert.strictEqual(yoruLight.semanticHighlighting, lightModern.semanticHighlighting);
		assert.deepStrictEqual(yoruLight.tokenColors, lightModern.tokenColors);
		assert.ok(yoruLight.tokenColors.length > 0, 'Expected syntax token colors inherited from Light Modern.');

		const preservedKeys = [
			'editor.background',
			'editor.foreground',
			'editor.selectionHighlightBackground',
			'editor.inactiveSelectionBackground',
			'editorGutter.addedBackground',
			'editorGutter.deletedBackground',
			'editorGutter.modifiedBackground',
			'errorForeground',
			'terminal.foreground',
			'terminal.tab.activeBorder',
			'terminal.inactiveSelectionBackground',
			'terminalCursor.foreground',
		];

		for (const key of preservedKeys) {
			assert.strictEqual(
				yoruLight.getColor(key)?.toString(),
				lightModern.getColor(key)?.toString(),
				`Expected "${key}" in YORU Light to equal Light Modern.`
			);
		}

		assert.strictEqual(yoruLight.getColor('titleBar.activeBackground')?.toString(), '#f3e9e2');
		assert.strictEqual(yoruLight.getColor('activityBar.background')?.toString(), '#f3e9e2');
		assert.strictEqual(yoruLight.getColor('sideBar.background')?.toString(), '#fbf6f2');
		assert.strictEqual(yoruLight.getColor('button.background')?.toString(), '#a0360a');
		assert.strictEqual(yoruLight.getColor('focusBorder')?.toString(), '#c04000');
		assert.strictEqual(yoruLight.getColor('tab.activeBorderTop')?.toString(), '#a0360a');
	});
});
