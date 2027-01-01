/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { readShellCommands } from '../../../node/engine/engineShell.js';

suite('YORU engine shell commands', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	function words(text: string): (readonly string[])[] {
		return readShellCommands(text).map(command => command.words).filter(words => words.length);
	}

	test('takes the quotes off, as the shell does', () => {
		assert.deepStrictEqual(words(`'rm' "-r"f a\\ b r\\m 'it'"'"s $'a\\'\\x41\\n' "a \\"b\\" \\c" ""`), [['rm', '-rf', 'a b', 'rm', `it's`, `a'A\n`, 'a "b" \\c', '']]);
		assert.deepStrictEqual(words('rm \\\n  -r a # not -f\nls'), [['rm', '-r', 'a'], ['ls']]);
		assert.deepStrictEqual(words('echo a#b $# "$A" ${A:-b c}'), [['echo', 'a#b', '$#', '$A', '${A:-b c}']]);
	});

	test('finds every command of a line', () => {
		assert.deepStrictEqual(words('a && b||c|d;e&f |& g\nh'), [...'abcdefgh'].map(name => [name]));
		assert.deepStrictEqual(words('(a; (b)); { c; }; ! d; time e'), [...'abcde'].map(name => [name]));
	});

	test('finds commands inside other ones', () => {
		assert.deepStrictEqual(words('a "x $(b "$(c)") y" `d \\`e\\`` ${A:-$(f)} <(g) $((1 << $(h)))').map(([name]) => name).sort(), [...'abcdefgh']);
	});

	test('finds commands in loops, conditions and functions', () => {
		assert.deepStrictEqual(words('if a; then b; elif c; then d; else e; fi'), [...'abcde'].map(name => [name]));
		assert.deepStrictEqual(words('for x in 1 2; do a; done; while b; do c; done').filter(([name]) => name.length === 1), [['a'], ['b'], ['c']]);
		assert.deepStrictEqual(words('case $x in y) a;; *) b;; esac').filter(([name]) => name.length === 1 && name !== '*'), [['a'], ['b']]);
		assert.deepStrictEqual(words('f() { a; }; function g { b; }').filter(([name]) => name === 'a' || name === 'b'), [['a'], ['b']]);
	});

	test('tells assignments and files from arguments', () => {
		assert.deepStrictEqual(readShellCommands('A=1 B="x y" cmd C=2 <in 2>err >>out &>all 2>&1'), [
			{ words: ['cmd', 'C=2'], assignments: ['A=1', 'B=x y'], files: ['in', 'err', 'out', 'all', '1'], input: '' },
		]);
		assert.deepStrictEqual(readShellCommands('> file; A=1').map(({ files, assignments }) => [files, assignments]), [[['file'], []], [[], ['A=1']]]);
		assert.deepStrictEqual(words('echo 2 >a'), [['echo', '2']]);
	});

	test('reads here-documents as input, not as commands', () => {
		assert.deepStrictEqual(readShellCommands(`git commit -m "$(cat <<'EOF'\nrm -rf $(a) \`b\` it's (\nEOF\n)" && c`).map(({ words, input }) => [words[0], input]), [
			['git', ''], ['cat', `rm -rf $(a) \`b\` it's (\n`], ['c', ''],
		]);
		assert.deepStrictEqual(readShellCommands('cat <<-A <<B; x\n\tone $(y)\n\tA\ntwo\nB\nz').map(({ words, input }) => [words[0], input]), [
			['cat', 'one $(y)\ntwo\n'], ['x', ''], ['y', ''], ['z', ''],
		]);
		assert.deepStrictEqual(readShellCommands('bash <<< "a b"'), [{ words: ['bash'], assignments: [], files: [], input: 'a b\n' }]);
	});

	test('refuses what ends too early, and always ends itself', () => {
		for (const text of [`a 'b`, 'a "b', 'a $(b', 'a `b', 'a ${b', '(a', '((1', `a $'b`]) {
			assert.throws(() => readShellCommands(text), /is not closed/, text);
		}
		for (const text of ['', ' ', '\u00a0', '\f\v', ')', '\\', '$', '&', '<', '<<', 'a <<EOF', '&>', ';;', '}', '#', 'a\\']) {
			readShellCommands(text);
		}
	});
});
