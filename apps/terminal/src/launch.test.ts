import {
	fauxAssistantMessage,
	fauxProvider,
	fauxToolCall,
} from '@earendil-works/pi-ai';
import { parse_launch } from '@svarness/app/args';
import * as model from '@svarness/model';
import { open_database } from '@svarness/sqlite';
import {
	mkdirSync,
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { testRender } from 'opentui-svelte';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import App from './app.svelte';
import { initial_input, open_runtime } from './open-app.ts';
import { print_reply, prompt_input } from './print.ts';
import { frame_with } from './test/frames.ts';

function workspace() {
	const dir = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-launch-'),
	);

	const cwd = dir.path;
	vi.stubEnv('SVARNESS_DB_PATH', join(cwd, 'state.db'));
	vi.stubEnv('XDG_CONFIG_HOME', join(cwd, 'config'));
	vi.stubEnv('SVARNESS_MODEL', undefined);
	onTestFinished(() => {
		vi.unstubAllEnvs();
		dir.remove();
	});

	const faux = fauxProvider({
		provider: 'fake',
		models: [{ id: 'plain', reasoning: false }],
	});

	const live = {
		...model,
		async open_model_access() {
			const access = await model.open_model_access();
			access.register(faux.provider);

			return access;
		},
	};

	function flags(args: string[]) {
		const parsed = parse_launch(args, cwd);

		if (parsed.kind !== 'live')
			throw new Error('Expected live launch');

		return parsed;
	}

	async function print(args: string[], pipe = '') {
		const input = await prompt_input(
			flags(args),
			Readable.from([pipe]),
		);

		using memory = input.no_session
			? open_database(':memory:')
			: undefined;

		const app = await open_runtime({
			cwd,
			live,
			flags: input,
			memory,
		});

		try {
			const output = await print_reply(app.props, input);

			return { output, session: app.session() };
		} finally {
			await app.close();
		}
	}

	return { cwd, live, faux, flags, print };
}

const choose = ['--model', 'fake/plain'];

test('print combines stdin with instructions, saves a resumable session and restores its model', async () => {
	const { print, faux } = workspace();
	faux.setResponses([
		fauxAssistantMessage('One.'),
		fauxAssistantMessage('Two.'),
	]);

	const first = await print(
		[...choose, '--mode', 'json', 'Review'],
		'my diff',
	);

	const { id } = first.session;
	expect(JSON.parse(first.output)).toEqual({
		reply: 'One.',
		session_id: id,
	});
	const next = await print(['--resume', id, '-p', 'Continue']);
	expect(next.output).toBe('Two.');
	expect(next.session.id).toBe(id);
	expect(next.session.messages.map((m) => m.text)).toEqual([
		'Review\n\nmy diff',
		'One.',
		'Continue',
		'Two.',
	]);
});

test('a print extension observes the resumed session, not the temporary startup id', async () => {
	const { cwd, print, faux } = workspace();
	faux.setResponses([
		fauxAssistantMessage('One'),
		fauxAssistantMessage('Two'),
	]);
	const { session } = await print([...choose, 'First']);
	const file = join(cwd, 'observer.mjs');
	writeFileSync(
		file,
		`import { appendFileSync } from 'node:fs';
		export default function (api) {
			const log = ({ reason, workspace, id, signal }) =>
				appendFileSync(workspace + '/events', [reason, id, signal.aborted].join(' ') + '\\n');
			api.on('session_start', log);
			api.on('session_end', log);
		}`,
	);
	await print(['-e', file, '--resume', session.id, 'Next']);
	expect(readFileSync(join(cwd, 'events'), 'utf8')).toBe(
		`resume ${session.id} false\ndispose ${session.id} true\n`,
	);
});

test('a loaded extension can mask private values in the stored tool log', async () => {
	const { cwd, print, faux } = workspace();
	const extension = join(cwd, 'mask.mjs');
	const secret = 'private-example-value';
	writeFileSync(
		join(cwd, 'example.txt'),
		`sample ${secret} public-label`,
	);
	writeFileSync(
		join(cwd, 'private.json'),
		JSON.stringify({ secret, label: 'public-label' }),
	);
	writeFileSync(
		extension,
		`export default api => {
			const file = api.helpers.private_file(api.cwd + '/private.json');
			api.register_redactions(() => [JSON.parse(file.read()).secret]);
			api.register_redactions(async () => { throw new Error(file.read()); });
		}`,
	);
	faux.setResponses([
		fauxAssistantMessage(
			[fauxToolCall('read', { path: 'example.txt' })],
			{ stopReason: 'toolUse' },
		),
		fauxAssistantMessage('Done.'),
	]);

	await print([...choose, '-e', extension, 'Check the example']);
	using db = open_database(join(cwd, 'state.db'));
	const row = db.prepare('SELECT payload_json FROM tool_spans').get();
	const payload = JSON.stringify(row);
	expect(payload).toContain(
		'sample [REDACTED:Known Secret] public-label',
	);
	expect(payload).not.toContain(secret);
});

test('piped text alone runs once and --no-session does not leave a transcript', async () => {
	const { print, faux } = workspace();
	faux.setResponses([fauxAssistantMessage('Temporary')]);

	const { session, output } = await print(
		[...choose, '--no-session', '--mode', 'json'],
		'secret',
	);

	expect(JSON.parse(output)).toEqual({ reply: 'Temporary' });
	expect(session.messages[0].text).toBe('secret');
	await expect(
		print(['--resume', session.id, 'retry']),
	).rejects.toThrow('no longer available');
	await expect(print(['-p'])).rejects.toThrow('Supply a prompt');
});

test('print fails instead of waiting for a trust decision or loading untrusted project code', async () => {
	const { cwd, print, faux } = workspace();
	const folder = join(cwd, '.svarness', 'extensions');
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, 'test.js'), 'export default () => {}');
	await expect(print([...choose, 'check'])).rejects.toThrow(
		'--no-approve',
	);
	faux.setResponses([fauxAssistantMessage('Done')]);
	expect(
		(await print(['--no-approve', ...choose], 'check')).output,
	).toBe('Done');
});

for (const width of [48, 120])
	test(`--resume opens the workspace picker and a positional prompt goes to chat at ${width} columns`, async () => {
		const { cwd, live, flags, print, faux } = workspace();
		faux.setResponses([
			fauxAssistantMessage('Saved answer'),
			fauxAssistantMessage('Next answer'),
		]);
		const saved = await print([...choose, 'First question']);
		const picker = flags(['--resume']);
		const app = await open_runtime({ cwd, live, flags: picker });
		onTestFinished(app.close);

		const ui = await testRender(App, {
			width,
			height: 36,
			props: app.props,
		});

		onTestFinished(() => ui.dispose());
		await initial_input(app.props, picker);
		await frame_with(ui, 'Workspace history');
		ui.mockInput.pressEnter();
		await frame_with(ui, 'Saved answer');
		expect(app.session().id).toBe(saved.session.id);
		await initial_input(app.props, flags(['/literal prompt']));
		await frame_with(ui, 'Next answer');
		expect(app.session().messages.at(-2)?.text).toBe(
			'/literal prompt',
		);
	});
