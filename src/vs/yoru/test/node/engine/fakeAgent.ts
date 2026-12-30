/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// The program behind `FakeAdapter`. It does the steps in its first argument, one after another.

import { spawn } from 'child_process';
import * as fs from 'fs';
import type { AgentEvent } from '../../../common/engine/engineAgent.js';
import type { FakeStep } from './fakeAdapter.js';

function print(event: AgentEvent): void {
	fs.writeSync(1, `${JSON.stringify(event)}\n`);
}

async function doStep(step: FakeStep): Promise<void> {
	if ('event' in step) {
		print(step.event);
	} else if ('write' in step) {
		await fs.promises.writeFile(step.write, step.content ?? step.write);
		print({ type: 'file_write', path: step.write });
	} else if ('run' in step) {
		// in a process group of its own, as real agents do
		const child = spawn('/bin/sh', ['-c', step.run], { detached: true, stdio: ['ignore', 'ignore', 'inherit'] });
		const exitCode = await new Promise<number>(resolve => child.on('exit', code => resolve(code ?? -1)));
		print({ type: 'command', command: step.run, exitCode });
	} else if ('print' in step) {
		fs.writeSync(step.to === 'stderr' ? 2 : 1, `${step.print}\n`);
	} else if ('hang' in step) {
		await new Promise(() => setInterval(() => { }, 60_000));
	} else {
		process.exit(step.exit);
	}
}

for (const step of JSON.parse(process.argv[2]) as FakeStep[]) {
	await doStep(step);
}
