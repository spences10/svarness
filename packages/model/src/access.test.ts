import {
	fauxAssistantMessage,
	fauxProvider,
	fauxText,
	fauxThinking,
	registerSessionResourceCleanup,
	type AuthInteraction,
	type Provider,
	type SimpleStreamOptions,
} from '@earendil-works/pi-ai';
import {
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	afterEach,
	expect,
	onTestFinished,
	test,
} from 'vite-plus/test';
import { login_methods, open_model_access } from './access.ts';
import { create_live_model, env_selection } from './index.ts';
import { mask, redact } from './secrets.ts';

const roots: string[] = [];
const saved_env = { ...process.env };

function auth_path() {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-access-'));
	roots.push(dir);

	return join(dir, 'svarness', 'auth.json');
}

// Environment keys pi-ai reads for the providers these tests touch.
for (const key of Object.keys(process.env))
	if (/_API_KEY$|_TOKEN$/.test(key)) delete process.env[key];

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
	process.env = { ...saved_env };

	for (const key of Object.keys(process.env))
		if (/_API_KEY$|_TOKEN$/.test(key)) delete process.env[key];
});

const failure = (promise: Promise<unknown>) =>
	promise.then(
		() => '',
		(error: Error) => error.message,
	);

function typing(...answers: string[]): AuthInteraction {
	return {
		prompt: async () => answers.shift() ?? '',
		notify() {},
	};
}

test('secrets are masked to dots and redacted from messages', () => {
	expect(mask('sk-live-1234567890abcdef')).toBe('••••••••••••');
	expect(mask('')).toBe('');
	expect(
		redact('bad key sk-abcdef1234 rejected', ['sk-abcdef1234']),
	).toBe(`bad key ${mask('sk-abcdef1234')} rejected`);
});

test('subscription sign-ins are left out unless allowed; API keys and other sign-ins stay', async () => {
	const access = await open_model_access({ auth_path: auth_path() });
	const by_id = new Map(access.providers().map((p) => [p.id, p]));

	const types = (id: string) =>
		by_id.get(id)?.methods.map((m) => m.type) ?? [];

	expect(types('anthropic')).toEqual(['api_key']);
	expect(types('openai')).toEqual(['api_key']);
	expect(types('openrouter')).toEqual(['oauth', 'api_key']);

	for (const id of ['github-copilot', 'kimi-coding', 'xai', 'meta'])
		expect(types(id)).toEqual(['api_key']);
	// ChatGPT/Codex sign-in is allowed.
	expect(types('openai-codex')).toEqual(['oauth']);

	// With nothing allowed, a subscription-only provider has no way in.
	const none = await open_model_access({
		auth_path: auth_path(),
		allowed: new Set(),
	});

	expect(none.providers().some((p) => p.id === 'openai-codex')).toBe(
		false,
	);

	const provider = {
		id: 'x',
		auth: {
			oauth: { name: 'X', isSubscription: true },
			apiKey: { name: 'X key', login() {} },
		},
	} as unknown as Provider;

	expect(login_methods(provider).map((m) => m.type)).toEqual([
		'api_key',
	]);
	expect(
		login_methods(provider, new Set(['x'])).map((m) => m.type),
	).toEqual(['oauth', 'api_key']);
});

test('models come from the catalogue, with thinking levels only for reasoning models', async () => {
	const access = await open_model_access({ auth_path: auth_path() });
	const models = access.models('anthropic');
	expect(models.length).toBeGreaterThan(0);

	for (const m of models) expect(m.provider).toBe('anthropic');

	const faux = fauxProvider({
		provider: 'plain',
		models: [{ id: 'flat', reasoning: false }],
	});

	access.register(faux.provider);
	expect(access.model('plain', 'flat')?.thinking).toEqual([]);
	expect(
		access.models('openai').some((m) => m.thinking.includes('high')),
	).toBe(true);
});

test('an environment API key is used when nothing is stored; a provider must be chosen otherwise', async () => {
	const access = await open_model_access({ auth_path: auth_path() });
	expect(await failure(access.resolve({}))).toMatch(/\/login/);
	process.env.OPENAI_API_KEY = 'sk-env-test';
	expect(await access.configured()).toEqual([
		{ provider: 'openai', source: 'OPENAI_API_KEY', type: 'api_key' },
	]);
	expect(await failure(access.resolve({}))).toMatch(
		'Choose a model for OpenAI with /model.',
	);
	const id = access.models('openai')[0].id;
	const { model } = await access.resolve({ model: id });
	expect(model.provider).toBe('openai');
	expect(
		await failure(
			access.resolve({ provider: 'anthropic', model: 'x' }),
		),
	).toMatch(/No credentials for Anthropic/);
});

test('an API key login is stored 0600 in svarness’s file and removed by logout', async () => {
	const path = auth_path();
	const access = await open_model_access({ auth_path: path });
	await access.login('openai', 'api_key', typing('sk-stored-test'));
	expect(statSync(path).mode & 0o777).toBe(0o600);
	expect(JSON.parse(readFileSync(path, 'utf8')).openai.type).toBe(
		'api_key',
	);
	expect(await access.source('openai')).toEqual({
		provider: 'openai',
		source: 'stored',
		type: 'api_key',
	});
	await access.logout('openai');
	expect(await access.stored()).toEqual([]);
	expect(
		await failure(access.login('anthropic', 'oauth', typing())),
	).toMatch(/does not offer/);
	await access.close();
});

function cleanup_log() {
	const log: (string | undefined)[] = [];
	onTestFinished(
		registerSessionResourceCleanup((id) => log.push(id)),
	);

	return log;
}

test('close releases cached sessions once, without closing a session still in use', async () => {
	const cleaned = cleanup_log();
	const first = await open_model_access({ auth_path: auth_path() });
	const next = await open_model_access({ auth_path: auth_path() });
	const faux = fauxProvider();
	first.register(faux.provider);
	next.register(faux.provider);

	function ask(access: typeof first, session?: string) {
		faux.appendResponses([fauxAssistantMessage('hello')]);
		const options = { sessionId: session };

		return access
			.stream(faux.getModel(), { messages: [] }, options)
			.result();
	}

	await Promise.all([
		ask(first, 'parent'),
		ask(first, 'agent'),
		ask(first, 'agent'),
		ask(first),
		ask(next, 'parent'),
	]);
	expect(cleaned).toEqual([]);
	await Promise.all([first.close(), first.close()]);
	expect(cleaned).toEqual(['agent']);
	await next.close();
	expect(cleaned).toEqual(['agent', 'parent']);
});

test('close does not wait for a provider that ignores abort and cleans up a late result', async () => {
	const access = await open_model_access({ auth_path: auth_path() });
	const faux = fauxProvider();
	const started = Promise.withResolvers<void>();
	const finish = Promise.withResolvers<void>();
	const cleaned = cleanup_log();
	access.register(faux.provider);
	faux.setResponses([
		async () => {
			started.resolve();
			await finish.promise;

			return fauxAssistantMessage('late');
		},
	]);

	const options = {
		sessionId: 'agent',
		signal: new AbortController().signal,
	};

	const result = access
		.stream(faux.getModel(), { messages: [] }, options)
		.result();

	await started.promise;
	await access.close();
	expect(cleaned).toEqual(['agent']);
	finish.resolve();
	expect((await result).stopReason).toBe('aborted');
	expect(cleaned).toEqual(['agent', 'agent']);
});

test('a failing cleanup does not skip the next session', async () => {
	const access = await open_model_access({ auth_path: auth_path() });
	const faux = fauxProvider();
	const cleaned = cleanup_log();
	onTestFinished(
		registerSessionResourceCleanup((id) => {
			if (id === 'parent') throw new Error('cleanup failed');
		}),
	);
	access.register(faux.provider);
	faux.setResponses([
		fauxAssistantMessage('a'),
		fauxAssistantMessage('b'),
	]);

	for (const id of ['parent', 'agent']) {
		const options = { sessionId: id };

		await access
			.stream(faux.getModel(), { messages: [] }, options)
			.result();
	}

	await access.close();
	expect(cleaned).toEqual(['parent', 'agent']);
});

test('a refused credential file is not used, but environment keys still work', async () => {
	const path = auth_path();
	const real = path + '.real';
	await open_model_access({ auth_path: path });
	rmSync(path);
	writeFileSync(real, '{"openai":{"type":"api_key","key":"sk-x"}}');
	symlinkSync(real, path);
	const access = await open_model_access({ auth_path: path });
	expect(access.auth_error).toMatch(/symbolic link/);
	expect(await access.stored()).toEqual([]);
	expect(
		await failure(
			access.login('openai', 'api_key', typing('sk-new')),
		),
	).toMatch(/symbolic link/);
	process.env.OPENAI_API_KEY = 'sk-env-test';
	expect((await access.source('openai'))?.source).toBe(
		'OPENAI_API_KEY',
	);
});

test('the live model uses the chosen provider and model and passes the thinking level', async () => {
	const access = await open_model_access({ auth_path: auth_path() });
	const seen: (SimpleStreamOptions | undefined)[] = [];

	const faux = fauxProvider({
		provider: 'fake',
		models: [
			{ id: 'thinker', reasoning: true },
			{ id: 'plain', reasoning: false },
		],
	});

	faux.setResponses([
		(_context, options) => {
			seen.push(options);

			return fauxAssistantMessage('hello');
		},
		(_context, options) => {
			seen.push(options);

			return fauxAssistantMessage('again');
		},
	]);
	access.register(faux.provider);

	let selection = {
		provider: 'fake',
		model: 'thinker',
		thinking: 'high',
	};

	const model = create_live_model(
		undefined,
		() => selection,
		Promise.resolve(access),
	);

	const text: string[] = [];

	const run = () =>
		model.reply({
			messages: [{ role: 'user', text: 'hi' }],
			signal: new AbortController().signal,
			on_event(event) {
				if (event.type === 'text') text.push(event.delta);
			},
		});

	await run();
	expect(text.join('')).toContain('hello');
	expect(seen[0]?.reasoning).toBe('high');
	selection = { provider: 'fake', model: 'plain', thinking: 'high' };
	await run();
	expect(seen[1]?.reasoning).toBeUndefined();
});

test('the live model streams a reasoning model\u2019s thinking separately from its text', async () => {
	const access = await open_model_access({ auth_path: auth_path() });

	const faux = fauxProvider({
		provider: 'fake',
		models: [{ id: 'thinker', reasoning: true }],
	});

	faux.setResponses([
		fauxAssistantMessage([
			fauxThinking('Check the config first.'),
			fauxText('Done.'),
		]),
	]);
	access.register(faux.provider);

	const model = create_live_model(
		undefined,
		() => ({ provider: 'fake', model: 'thinker', thinking: 'high' }),
		Promise.resolve(access),
	);

	const thinking: string[] = [];
	const text: string[] = [];
	await model.reply({
		messages: [{ role: 'user', text: 'hi' }],
		signal: new AbortController().signal,
		on_event(event) {
			if (event.type === 'thinking') thinking.push(event.delta);

			if (event.type === 'text') text.push(event.delta);
		},
	});
	expect(thinking.join('')).toBe('Check the config first.');
	expect(text.join('')).toBe('Done.');
});

test('SVARNESS_MODEL=provider/model overrides the saved choice', () => {
	expect(env_selection('openai/gpt-x')).toEqual({
		provider: 'openai',
		model: 'gpt-x',
	});
	expect(env_selection('gpt-x')).toBeUndefined();
	expect(env_selection(undefined)).toBeUndefined();
});
