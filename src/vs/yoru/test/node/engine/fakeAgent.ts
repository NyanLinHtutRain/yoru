/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The program behind `FakeAdapter`. It does the steps in its first argument, one after another.

import { spawn } from 'child_process';
import * as fs from 'fs';
import { hasKey } from '../../../../base/common/types.js';
import type { AgentEvent } from '../../../common/engine/engineAgent.js';
import type { FakeStep } from './fakeAdapter.js';

function print(event: AgentEvent): void {
	fs.writeSync(1, `${JSON.stringify(event)}\n`);
}

async function doStep(step: FakeStep): Promise<void> {
	if (hasKey(step, { event: true })) {
		print(step.event);
	} else if (hasKey(step, { write: true })) {
		await fs.promises.writeFile(step.write, step.content ?? step.write);
		print({ type: 'file_write', path: step.write });
	} else if (hasKey(step, { run: true })) {
		// in a process group of its own, as real agents do
		const child = spawn('/bin/sh', ['-c', step.run], { detached: true, stdio: ['ignore', 'ignore', 'inherit'] });
		const exitCode = await new Promise<number>(resolve => child.on('exit', code => resolve(code ?? -1)));
		print({ type: 'command', command: step.run, exitCode });
	} else if (hasKey(step, { print: true })) {
		fs.writeSync(step.to === 'stderr' ? 2 : 1, `${step.print}\n`);
	} else if (hasKey(step, { hang: true })) {
		await new Promise(() => setInterval(() => { }, 60_000));
	} else {
		process.exit(step.exit);
	}
}

for (const step of JSON.parse(process.argv[2]) as FakeStep[]) {
	await doStep(step);
}
