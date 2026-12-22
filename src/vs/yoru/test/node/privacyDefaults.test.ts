/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from '../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../base/test/common/utils.js';
import { DefaultConfiguration } from '../../../platform/configuration/common/configurations.js';
import { Extensions as ConfigurationExtensions, IConfigurationRegistry } from '../../../platform/configuration/common/configurationRegistry.js';
import { TestConfigurationService } from '../../../platform/configuration/test/common/testConfigurationService.js';
import { NullLogService } from '../../../platform/log/common/log.js';
import { Registry } from '../../../platform/registry/common/platform.js';
import { TELEMETRY_SETTING_ID, TelemetryConfiguration, TelemetryLevel } from '../../../platform/telemetry/common/telemetry.js';
import '../../../platform/telemetry/common/telemetryService.js';
import { getTelemetryLevel } from '../../../platform/telemetry/common/telemetryUtils.js';

function findRepoRoot(): string {
	let current = dirname(fileURLToPath(import.meta.url));
	while (true) {
		if (fs.existsSync(join(current, 'product.json')) && fs.existsSync(join(current, 'package.json'))) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) {
			throw new Error('Could not locate repository root containing product.json.');
		}
		current = parent;
	}
}

function collectStrings(value: unknown, path: string, out: Array<{ path: string; value: string }>): void {
	if (typeof value === 'string') {
		out.push({ path, value });
		return;
	}
	if (Array.isArray(value)) {
		value.forEach((item, index) => collectStrings(item, `${path}[${index}]`, out));
		return;
	}
	if (value && typeof value === 'object') {
		for (const [key, child] of Object.entries(value)) {
			collectStrings(child, path ? `${path}.${key}` : key, out);
		}
	}
}

interface IProductJsonShape {
	readonly configurationDefaults?: Record<string, unknown>;
	readonly builtInExtensionsEnabledWithAutoUpdates?: unknown;
	readonly [key: string]: unknown;
}

suite('YORU privacy defaults', () => {
	const disposables = ensureNoDisposablesAreLeakedInTestSuite();

	const repoRoot = findRepoRoot();
	const productJson = JSON.parse(fs.readFileSync(join(repoRoot, 'product.json'), 'utf8')) as IProductJsonShape;

	test('product.json defaults telemetry off and disables built-in Copilot AI features', () => {
		const configurationDefaults = productJson.configurationDefaults;
		assert.ok(configurationDefaults && typeof configurationDefaults === 'object', 'product.json must define configurationDefaults');
		assert.strictEqual(configurationDefaults[TELEMETRY_SETTING_ID], TelemetryConfiguration.OFF);
		assert.strictEqual(configurationDefaults['chat.disableAIFeatures'], true);
	});

	test('product.json removes Microsoft and Copilot network service entries', () => {
		const forbiddenKeys = [
			'defaultChatAgent',
			'voiceWsUrl',
			'webviewContentExternalBaseUrlTemplate',
			'trustedExtensionAuthAccess',
			'agentsTelemetryAppName',
			'aiConfig',
			'tasConfig',
			'enableTelemetry',
			'crashReporter',
			'appCenter',
			'configurationSync.store',
			'editSessions.store',
			'mcpGallery',
			'chatParticipantRegistry',
			'emergencyAlertUrl',
			'npsSurveyUrl',
			'surveys',
			'settingsSearchUrl',
			'updateUrl',
			'profileTemplatesUrl',
			'authClientIdMetadataUrl',
		];

		for (const key of forbiddenKeys) {
			assert.strictEqual(productJson[key], undefined, `product.json must not define "${key}"`);
		}

		assert.deepStrictEqual(productJson.builtInExtensionsEnabledWithAutoUpdates, []);
	});

	test('product.json contains no Microsoft telemetry, CDN, voice, or Copilot URLs', () => {
		const forbiddenHostPatterns = [
			/microsoft\.com/i,
			/visualstudio\.com/i,
			/vscode-cdn\.net/i,
			/vscode-unpkg\.net/i,
			/msecnd\.net/i,
			/trafficmanager\.net/i,
			/aka\.ms/i,
			/api\.github\.com\/copilot/i,
		];

		const allStrings: Array<{ path: string; value: string }> = [];
		collectStrings(productJson, '', allStrings);

		for (const entry of allStrings) {
			// builtInExtensions[*].repo records upstream source repositories of MIT-licensed bundled extensions
			if (/^builtInExtensions\[\d+\]\.repo$/.test(entry.path)) {
				continue;
			}
			for (const pattern of forbiddenHostPatterns) {
				assert.ok(
					!pattern.test(entry.value),
					`Unexpected Microsoft/Copilot host in product.json at "${entry.path}": ${entry.value}`
				);
			}
		}
	});

	test('configurationRegistry applies product.json telemetry default and still allows user opt-in', async () => {
		const configurationRegistry = Registry.as<IConfigurationRegistry>(ConfigurationExtensions.Configuration);
		const property = configurationRegistry.getConfigurationProperties()[TELEMETRY_SETTING_ID];
		assert.ok(property, `Expected ${TELEMETRY_SETTING_ID} to be registered`);
		assert.strictEqual(property.default, TelemetryConfiguration.OFF);

		const defaultConfiguration = disposables.add(new DefaultConfiguration(new NullLogService()));
		const model = await defaultConfiguration.initialize();
		const defaultLevel = model.getValue<string>(TELEMETRY_SETTING_ID);
		assert.strictEqual(defaultLevel, TelemetryConfiguration.OFF);

		assert.strictEqual(
			getTelemetryLevel(new TestConfigurationService({ [TELEMETRY_SETTING_ID]: defaultLevel })),
			TelemetryLevel.NONE
		);
		assert.strictEqual(
			getTelemetryLevel(new TestConfigurationService({ [TELEMETRY_SETTING_ID]: TelemetryConfiguration.ON })),
			TelemetryLevel.USAGE
		);
	});
});
