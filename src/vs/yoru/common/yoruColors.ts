/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { localize } from '../../nls.js';
import { ColorIdentifier, registerColor } from '../../platform/theme/common/colorRegistry.js';

// ------ YORU chrome tokens (mahogany palette; see docs/DESIGN-SYSTEM.md, OQ-02)

export const yoruBrand = registerColor(
	'yoru.brand',
	{
		dark: '#C04000',
		light: '#A0360A',
		hcDark: '#FF7A3D',
		hcLight: '#802400',
	},
	localize('yoru.brand', 'Primary YORU mahogany brand color for buttons, links, active indicators, and logo.')
);

export const yoruBrandStrong = registerColor(
	'yoru.brandStrong',
	{
		dark: '#8E2E12',
		light: '#7A2610',
		hcDark: '#FFA070',
		hcLight: '#5C1800',
	},
	localize('yoru.brandStrong', 'Strong YORU mahogany color for pressed states and selected agent cell borders.')
);

export const yoruFrame = registerColor(
	'yoru.frame',
	{
		dark: '#2A120C',
		light: '#F3E9E2',
		hcDark: '#000000',
		hcLight: '#FFFFFF',
	},
	localize('yoru.frame', 'YORU mahogany chrome frame color for the title bar, activity bar, and agents grid frame.')
);

export const yoruSurface = registerColor(
	'yoru.surface',
	{
		dark: '#1E0E0A',
		light: '#FBF6F2',
		hcDark: '#0A0402',
		hcLight: '#FFFDFB',
	},
	localize('yoru.surface', 'YORU surface background color for panels behind the editor.')
);

export const yoruOnBrand = registerColor(
	'yoru.onBrand',
	{
		dark: '#FFF4EE',
		light: '#FFFFFF',
		hcDark: '#000000',
		hcLight: '#FFFFFF',
	},
	localize('yoru.onBrand', 'Foreground text and icon color displayed on top of the YORU brand color.')
);

export const yoruFocus = registerColor(
	'yoru.focus',
	{
		dark: '#E0693A',
		light: '#C04000',
		hcDark: '#FF945E',
		hcLight: '#8F2A00',
	},
	localize('yoru.focus', 'Focus ring color for interactive YORU elements.')
);

// ------ Agent state colors (proposed hex values; see docs/DESIGN-SYSTEM.md, OQ-02)
// Chosen to stay distinct from VS Code diff, git decoration, and diagnostic colors.

export const yoruAgentStateRunning = registerColor(
	'yoru.agentState.running',
	{
		dark: yoruBrand,
		light: yoruBrand,
		hcDark: yoruBrand,
		hcLight: yoruBrand,
	},
	localize('yoru.agentState.running', 'Indicator color for a running agent in agent cell headers and the queue.')
);

export const yoruAgentStateWaitingForCi = registerColor(
	'yoru.agentState.waitingForCi',
	{
		dark: '#E5B53B',
		light: '#9A6700',
		hcDark: '#FFCA4B',
		hcLight: '#754C00',
	},
	localize('yoru.agentState.waitingForCi', 'Indicator color for an agent waiting for CI checks.')
);

export const yoruAgentStateFixing = registerColor(
	'yoru.agentState.fixing',
	{
		dark: '#F08A4B',
		light: '#B54D04',
		hcDark: '#FFA366',
		hcLight: '#8F3D00',
	},
	localize('yoru.agentState.fixing', 'Indicator color for an agent fixing CI or review feedback.')
);

export const yoruAgentStateNeedsReview = registerColor(
	'yoru.agentState.needsReview',
	{
		dark: '#A87FFB',
		light: '#6D3EC7',
		hcDark: '#C7A6FF',
		hcLight: '#4F21A8',
	},
	localize('yoru.agentState.needsReview', 'Outline and indicator color for an agent task that needs human review.')
);

export const yoruAgentStateMerged = registerColor(
	'yoru.agentState.merged',
	{
		dark: '#34C78A',
		light: '#167A52',
		hcDark: '#5EE8AE',
		hcLight: '#0C593A',
	},
	localize('yoru.agentState.merged', 'Indicator color for an agent task whose pull request has merged.')
);

export const yoruAgentStateFailed = registerColor(
	'yoru.agentState.failed',
	{
		dark: '#E85D70',
		light: '#BA1C34',
		hcDark: '#FF7588',
		hcLight: '#8C0F24',
	},
	localize('yoru.agentState.failed', 'Indicator color for a failed agent task.')
);

export const yoruAgentStateQueued = registerColor(
	'yoru.agentState.queued',
	{
		dark: '#949AA3',
		light: '#5C636E',
		hcDark: '#C2C8D1',
		hcLight: '#3F454F',
	},
	localize('yoru.agentState.queued', 'Indicator color for a queued or waiting agent task.')
);

export const YORU_CHROME_COLOR_IDS: readonly ColorIdentifier[] = [
	yoruBrand,
	yoruBrandStrong,
	yoruFrame,
	yoruSurface,
	yoruOnBrand,
	yoruFocus,
];

export const YORU_AGENT_STATE_COLOR_IDS: readonly ColorIdentifier[] = [
	yoruAgentStateRunning,
	yoruAgentStateWaitingForCi,
	yoruAgentStateFixing,
	yoruAgentStateNeedsReview,
	yoruAgentStateMerged,
	yoruAgentStateFailed,
	yoruAgentStateQueued,
];

export const YORU_COLOR_IDS: readonly ColorIdentifier[] = [
	...YORU_CHROME_COLOR_IDS,
	...YORU_AGENT_STATE_COLOR_IDS,
];
