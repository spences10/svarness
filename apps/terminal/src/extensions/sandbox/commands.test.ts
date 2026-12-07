import { afterEach, expect, test } from 'bun:test';
import { parse_sandbox_settings } from '@svarness/sandbox';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sandbox_command } from './commands';
import { SandboxSetup } from './setup';

const roots: string[] = [];

const stored = {
	providers: '',
	images: '',
	size: 'default',
	network: 'open',
	sites: '',
	limit: 'off',
	life: 'provider',
};

function setup(text: Partial<typeof stored> = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-sandbox-cmd-'));
	roots.push(dir);

	return new SandboxSetup({
		auth_path: join(dir, 'auth.json'),
		cwd: '/work',
		sandbox: () => parse_sandbox_settings({ ...stored, ...text }),
	});
}

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

const text = (result: ReturnType<typeof sandbox_command>) =>
	result.kind === 'message' ? result.text : '';

test('/sandbox says which providers agents may use, never a key', () => {
	const s = setup();

	expect(text(sandbox_command('', s))).toContain(
		'Daytona (daytona) · no key: /sandbox key daytona',
	);

	s.save('daytona', 'dtn_secret');

	const status = text(sandbox_command('status', s));

	expect(status).toContain(
		"Daytona (daytona) · ready · network: open (the provider's default access)",
	);
	expect(status).toContain(s.path);
	expect(status).not.toContain('dtn_secret');
});

test('/sandbox key opens the key panel, for one provider or to choose', () => {
	const s = setup();

	expect(sandbox_command('key', s)).toEqual({
		kind: 'panel',
		panel: 'key',
	});
	expect(sandbox_command('key daytona', s)).toEqual({
		kind: 'panel',
		panel: 'key:daytona',
	});
	expect(() => sandbox_command('key fake', s)).toThrow(
		'No sandbox provider fake',
	);
	expect(() => s.save('daytona', '')).toThrow('Daytona needs a key.');
});

test('/sandbox forget removes the stored key', () => {
	const s = setup();

	s.save('daytona', 'dtn_secret');
	expect(text(sandbox_command('forget daytona', s))).toStartWith(
		'Removed the stored daytona key',
	);
	expect(s.keys()).toEqual({});
	expect(text(sandbox_command('forget daytona', s))).toBe(
		'No daytona key was stored.',
	);
});

test('a network the provider cannot keep is shown as the reason', () => {
	const s = setup({ providers: 'fake', network: 'none' });

	expect(text(sandbox_command('', s))).toContain(
		'Offline (tests and demo) (fake) · cannot keep the Sandbox network setting (none)',
	);
});

test('a provider with no default image is shown as needing one', () => {
	const s = setup();

	s.save('docker-cloud', 'someone:dckr_pat_SECRET');

	expect(text(sandbox_command('', s))).toContain(
		'Docker Cloud Sandboxes (docker-cloud) · no image: Sandbox images (F2)',
	);

	const named = setup({ images: 'docker-cloud=node:22-alpine' });

	named.save('docker-cloud', 'someone:dckr_pat_SECRET');

	expect(text(sandbox_command('', named))).toContain(
		'Docker Cloud Sandboxes (docker-cloud) · ready',
	);
});

test('clean-up with no keys asks no provider', async () => {
	expect(await setup().left_over()).toEqual({
		sandboxes: [],
		failed: [],
	});
	expect(sandbox_command('clean', setup())).toEqual({
		kind: 'panel',
		panel: 'clean',
	});
	expect(() => sandbox_command('nope', setup())).toThrow('Usage:');
	expect(() => sandbox_command('', undefined)).toThrow(
		'offline demo',
	);
});
