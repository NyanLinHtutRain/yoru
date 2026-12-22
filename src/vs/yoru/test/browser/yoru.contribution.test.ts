/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { isDisposable } from '../../../base/common/lifecycle.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../base/test/common/utils.js';
import { TestInstantiationService } from '../../../platform/instantiation/test/common/instantiationServiceMock.js';
import { ILogService, NullLogService } from '../../../platform/log/common/log.js';
import { getColorRegistry } from '../../../platform/theme/common/colorRegistry.js';
import { YoruWorkbenchContribution } from '../../browser/yoru.contribution.js';

suite('YoruWorkbenchContribution', () => {
	const store = ensureNoDisposablesAreLeakedInTestSuite();

	test('has a stable workbench contribution id', () => {
		assert.strictEqual(YoruWorkbenchContribution.ID, 'workbench.contrib.yoru');
	});

	test('instantiates via DI, logs a trace message, and disposes cleanly', () => {
		const traceMessages: string[] = [];
		const errorMessages: string[] = [];

		const logService = new class extends NullLogService {
			override trace(message: string): void {
				traceMessages.push(message);
			}
			override error(message: string | Error): void {
				errorMessages.push(String(message));
			}
		}();

		const instantiationService = store.add(new TestInstantiationService());
		instantiationService.stub(ILogService, logService);

		const contribution = store.add(instantiationService.createInstance(YoruWorkbenchContribution));
		assert.ok(contribution instanceof YoruWorkbenchContribution);
		assert.ok(isDisposable(contribution));
		assert.deepStrictEqual(errorMessages, []);
		assert.ok(traceMessages.some(message => message.includes('workbench contribution loaded')));
	});

	test('registers YORU color ids when the workbench entry point is loaded', () => {
		const registeredIds = new Set(getColorRegistry().getColors().map(c => c.id));
		assert.ok(registeredIds.has('yoru.brand'), 'Expected "yoru.brand" to be registered by yoru.contribution.ts');
		assert.ok(registeredIds.has('yoru.agentState.running'), 'Expected "yoru.agentState.running" to be registered by yoru.contribution.ts');
	});
});
