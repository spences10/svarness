import { Buffer } from 'node:buffer';
import { describe, expect, test } from 'vite-plus/test';
import { known_value_forms, redact_text } from './index.ts';

const join = (...parts: string[]) => parts.join('');
const pem_header = join('-----', 'BEGIN PRIVATE KEY', '-----');
const pem_footer = join('-----', 'END PRIVATE KEY', '-----');

const pem_body = Buffer.from(
	'synthetic key material, never an issued key',
).toString('base64');

function masked(input: string, known: readonly string[] = []) {
	const first = redact_text(input, known);
	expect(redact_text(first.text, known)).toEqual({
		text: first.text,
		count: 0,
	});

	return first;
}

describe('provider token formats', () => {
	test.each([
		['GitHub Token', join('ghp', '_', 'a'.repeat(36))],
		[
			'GitHub Fine-grained PAT',
			join('github', '_pat_', 'A1'.repeat(15)),
		],
		['GitLab Token', join('glpat', '-', 'x'.repeat(20))],
		['Slack Token', join('xoxb', '-', '1234567890-'.repeat(2))],
		['npm Token', join('npm', '_', 'b'.repeat(36))],
		['AWS Access Key', join('AKIA', 'ABCDEFGHIJKLMNOP')],
		['Stripe Live Key', join('sk_live', '_', 'c'.repeat(24))],
		['OpenAI/Anthropic API Key', join('sk-', 'ant-', 'd'.repeat(30))],
		[
			'JWT',
			join(
				'eyJ',
				'hbGciOiJIUzI1NiJ9',
				'.',
				'eyJzdWIiOiIxIn0x',
				'.',
				'e'.repeat(20),
			),
		],
		['Google API Key', join('AIza', 'f'.repeat(35))],
	])('%s', (label, token) => {
		expect(masked(`found ${token} in the log`)).toEqual({
			text: `found [REDACTED:${label}] in the log`,
			count: 1,
		});
	});
});

describe('credential fields', () => {
	const value = join('synthetic', '-field-value!');

	test('env, config and JSON values; names and other fields stay', () => {
		const input = [
			`export SERVICE_PASSWORD=${value}`,
			`auth_token = "${value}"`,
			`cursor_secret = '${value}' # comment`,
			'port=9090',
			`{"client_secret": "${value}", "name": "normal"}`,
		].join('\n');

		const result = masked(input);
		expect(result.count).toBe(4);
		expect(result.text).not.toContain(value);
		expect(result.text).toContain(
			"cursor_secret = '[REDACTED:Generic Password Field]' # comment",
		);
		expect(result.text).toContain('port=9090');
		expect(result.text).toContain('"name": "normal"');
	});

	test('a key=value after a log prefix', () => {
		expect(
			masked(`Error: worker exited (7): password=${value}`),
		).toEqual({
			text: 'Error: worker exited (7): password=[REDACTED:Generic Password Field]',
			count: 1,
		});
	});

	test('the AWS secret field keeps its own label', () => {
		expect(
			masked(`AWS_SECRET_ACCESS_KEY=${'a1B2'.repeat(10)}`).text,
		).toBe('AWS_SECRET_ACCESS_KEY=[REDACTED:AWS Secret Key]');
	});
});

describe('headers, URLs and keys', () => {
	test('authorization headers keep the scheme', () => {
		expect(
			masked('Authorization: Basic dXNlcjpwYXNzd29yZA==').text,
		).toBe(
			'Authorization: Basic [REDACTED:Authorization Credential]',
		);
		expect(
			masked(`curl -H "Authorization: Bearer ${'t'.repeat(24)}"`)
				.text,
		).toBe('curl -H "Authorization: Bearer [REDACTED:Bearer Token]"');
	});

	test('a connection URL with a password', () => {
		expect(
			masked('DATABASE=postgres://app:hunter2hunter2@db:5432/x').text,
		).toBe(
			'DATABASE=postgres://[REDACTED:Connection String with Password]@db:5432/x',
		);
	});

	test('a private-key block, but not a lone header', () => {
		const block = [pem_header, pem_body, pem_body, pem_footer].join(
			'\n',
		);

		expect(masked(`before\n${block}\nafter`)).toEqual({
			text: 'before\n[REDACTED:Private Key]\nafter',
			count: 1,
		});
		expect(redact_text(`docs mention ${pem_header} only`).count).toBe(
			0,
		);
	});
});

describe('ordinary code and text', () => {
	test.each([
		'const token = lexemes[index];',
		'let password = configuration.getPassword();',
		'const token = process.env.API_TOKEN;',
		'function parse(token: TokenOptions): void {}',
		'interface Options { password: CredentialOptions; }',
		'  token: Record<string, string>;',
		'token = lexemes[index]',
		'APP_PASSWORD=${PASSWORD_FROM_VAULT}',
		'API_KEY=$(lookup-credential)',
		'token: ${{ inputs.token }}',
		'{"password": {"type": "string"}}',
		'const key = "sk-short";',
		'git commit -m "Rotate the token used by CI"',
		Buffer.from('perfectly ordinary release notes and data').toString(
			'base64',
		),
		'a3f9c2e81b7d4f6a9c0e2b5d8f1a4c7e9b2d5f8a',
	])('%s', (input) => {
		expect(redact_text(input)).toEqual({ text: input, count: 0 });
	});
});

describe('known values', () => {
	const value = join('registered', '"/?', '-stored-key');

	test.each([
		['raw', value],
		['JSON', JSON.stringify(value).slice(1, -1)],
		['URI', encodeURIComponent(value)],
		['base64', Buffer.from(value).toString('base64')],
		['base64url', Buffer.from(value).toString('base64url')],
	])('masks the %s form only when registered', (_name, form) => {
		const input = `before ${form} after`;
		expect(redact_text(input).count).toBe(0);
		expect(masked(input, [value])).toEqual({
			text: 'before [REDACTED:Known Secret] after',
			count: 1,
		});
	});

	test.each(['', 'a:', 'API='])(
		'masks a value inside base64 text after "%s"',
		(before) => {
			const key = '>>>???' + value;
			const bytes = Buffer.from(before + key + '\n and more');

			for (const encoding of ['base64', 'base64url'] as const) {
				const { text, count } = masked(bytes.toString(encoding), [
					key,
				]);

				const [left, right] = text.split('[REDACTED:Known Secret]');

				expect(count).toBe(1);
				// At most the characters shared with the text around it stay.
				expect(left.length).toBeLessThanOrEqual(
					Math.ceil((before.length * 8) / 6),
				);
				expect(right.length).toBeLessThanOrEqual(
					Math.ceil(('\n and more'.length * 8) / 6) + 3,
				);
			}
		},
	);

	test('masks hex in either case', () => {
		const hex = Buffer.from(value).toString('hex');

		for (const form of [hex, hex.toUpperCase()])
			expect(masked(`${form}0a`, [value]).text).toBe(
				'[REDACTED:Known Secret]0a',
			);
	});

	test('large patterns keep longest matches, overlaps and marker boundaries', () => {
		const large = 'z'.repeat(100_000);
		const marker = '[REDACTED:Known Secret]';

		const secrets = [
			large,
			'prefix-123',
			'prefix-123456',
			'456-suffix',
			'REDACTED:Known Secret',
			'spans-[REDACTED',
		];

		expect(
			masked(
				`prefix-123456-suffix ${marker} spans-${marker}`,
				secrets,
			),
		).toEqual({ text: `${marker} ${marker} ${marker}`, count: 2 });
	});

	test('short values are not registered', () => {
		expect(known_value_forms(['', 'abc', 'short'])).toEqual([]);
	});

	test('never matches inside a marker already produced', () => {
		const input = '[REDACTED:Private Key] [REDACTED:Known Secret]';
		expect(redact_text(input, ['REDACTED:Known Secret'])).toEqual({
			text: input,
			count: 0,
		});
	});
});
