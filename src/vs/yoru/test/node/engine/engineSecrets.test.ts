/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { maskSecrets, maskSecretsIn } from '../../../node/engine/engineSecrets.js';

/** Made up, and put together here so that no scanner takes them for real ones. */
function fake(prefix: string, length: number): string {
	return prefix + 'a1B2c3D4'.repeat(length).slice(0, length);
}

const CAPITALS = 'ABCD1234EFGH5678';
const PRIVATE_KEY = ['-----BEGIN', 'OPENSSH PRIVATE KEY-----\nabc\ndef\n-----END', 'OPENSSH PRIVATE KEY-----'].join(' ');

suite('YORU engine secrets', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('masks every known format', () => {
		const secrets = [
			fake('ghp' + '_', 36), fake('gho' + '_', 36), fake('github' + '_pat_', 50), fake('glpat' + '-', 20), 'AKIA' + CAPITALS, fake('AI' + 'za', 35), fake('ya29' + '.', 40), fake('GOCSPX' + '-', 28),
			fake('sk-' + 'ant-api03-', 40), fake('sk-' + 'proj-', 40), fake('sk-' + 'or-v1-', 40), fake('sk' + '_live_', 24), fake('rk' + '_test_', 24), fake('whsec' + '_', 32), fake('xoxb' + '-', 30),
			fake('npm' + '_', 36), fake('pypi' + '-', 60), fake('hf' + '_', 34), `${fake('SG' + '.', 22)}.${fake('', 43)}`, 'dop' + '_v1_' + 'a1'.repeat(32), 'sbp' + '_' + 'a1'.repeat(20),
			`${fake('ey' + 'J', 20)}.${fake('ey' + 'J', 30)}.${fake('', 30)}`, PRIVATE_KEY,
		];
		for (const secret of secrets) {
			assert.strictEqual(maskSecrets(`before "${secret}" after`), 'before "[secret]" after', secret);
		}
		assert.strictEqual(maskSecrets(PRIVATE_KEY.slice(0, 50)), '[secret]', 'a key that was cut off');
	});

	test('masks what follows a name or an address, and keeps the rest', () => {
		const value = fake('', 12);
		assert.deepStrictEqual([
			`DB_PASSWORD=${value}`, `export MY_API_KEY="${value}"`, `{"ACCESS_TOKEN": "${value}"}`, `{\\"ACCESS_TOKEN\\":\\"${value}\\"}`, `SECRET_KEY_BASE: ${value} # x`,
			['postgres://me', `${value}@db.example.com/a`].join(':'), `curl -H "Authorization: Bearer ${value}" x`, `authorization=basic ${value}`,
		].map(maskSecrets), [
			'DB_PASSWORD=[secret]', 'export MY_API_KEY="[secret]"', '{"ACCESS_TOKEN": "[secret]"}', '{\\"ACCESS_TOKEN\\":\\"[secret]\\"}', 'SECRET_KEY_BASE: [secret] # x',
			'postgres://me:[secret]@db.example.com/a', 'curl -H "Authorization: Bearer [secret]" x', 'authorization=basic [secret]',
		]);
	});

	test('leaves everything else alone', () => {
		for (const text of [
			'', 'const token = await getToken(options);', 'TOKEN=$GITHUB_TOKEN', 'API_KEY="$(get-key)"', 'https://localhost:8080/a@b', 'git@github.com:a/b.git', 'the password is wrong', 'task-sk-a',
			'0123456789abcdef0123456789abcdef01234567', 'MAX_TOKENS=100000', 'src/secrets.ts:12:3', '-----BEGIN CERTIFICATE-----',
		]) {
			assert.strictEqual(maskSecrets(text), text);
		}
	});

	test('changes nothing the second time', () => {
		const text = maskSecrets(`A_TOKEN=${fake('', 20)} ${fake('ghp' + '_', 36)}`);
		assert.strictEqual(maskSecrets(text), text);
	});

	test('masks every text in an object', () => {
		const secret = fake('ghp' + '_', 36);
		assert.deepStrictEqual(maskSecretsIn({ a: secret, b: [1, secret, { c: `x ${secret}` }], d: null, e: undefined, f: true }), { a: '[secret]', b: [1, '[secret]', { c: 'x [secret]' }], d: null, e: undefined, f: true });
	});

	test('reads long texts quickly', () => {
		const start = Date.now();
		for (const text of ['A_'.repeat(500_000), 'a'.repeat(1_000_000), 'eyJ'.repeat(300_000), '-----BEGIN PRIVATE KEY-----'.repeat(2_000), 'x://a'.repeat(200_000)]) {
			maskSecrets(text);
		}
		assert.ok(Date.now() - start < 5_000, `${Date.now() - start} ms`);
	});
});
