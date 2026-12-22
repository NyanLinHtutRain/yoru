/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Disposable } from '../../base/common/lifecycle.js';
import { ILogService } from '../../platform/log/common/log.js';
import { IWorkbenchContribution, WorkbenchPhase, registerWorkbenchContribution2 } from '../../workbench/common/contributions.js';
import '../common/yoruColors.js';

/**
 * Single workbench entry point for YORU. All YORU workbench contributions,
 * views, and parts hang off this file so upstream workbench edits stay minimal.
 */
export class YoruWorkbenchContribution extends Disposable implements IWorkbenchContribution {
	static readonly ID = 'workbench.contrib.yoru';

	constructor(
		@ILogService logService: ILogService,
	) {
		super();
		logService.trace('[yoru] workbench contribution loaded');
	}
}

registerWorkbenchContribution2(YoruWorkbenchContribution.ID, YoruWorkbenchContribution, WorkbenchPhase.AfterRestored);
