import { expect, test } from 'vite-plus/test';
import {
	Conversation,
	transcript_text,
	type ToolOutcome,
	type ViewRunner,
} from './index.ts';

const lines_template = '<Text>{data.lines} lines</Text>';
const lines = () => ({ lines: 3 });

// A model that builds one view with the given script result, then says after.
async function build(
	run?: (chat: Conversation) => object | void,
	template = lines_template,
	name = 'Lines',
) {
	const scripts: string[] = [];

	const runner: ViewRunner | undefined = run && {
		async run(script) {
			scripts.push(script);

			return run(chat);
		},
	};

	let result: ToolOutcome | undefined;

	const chat = new Conversation({
		views: runner,
		model: {
			async reply({ on_event, views }) {
				on_event({ type: 'text', delta: 'Here.' });
				result = await views?.create(name, template, 'return x');
				on_event({ type: 'text', delta: ' After.' });
			},
		},
	});

	await chat.send('go');

	return { chat, reply: chat.messages[1], result, scripts };
}

test('create_view runs the script, stores the view and appends a marker', async () => {
	const { chat, reply, result, scripts } = await build(lines);
	expect(scripts).toEqual(['return x']);
	expect(reply.text).toBe('Here.\n\n::view(index=0)\n\n After.');
	expect(reply.views).toEqual([
		{ name: 'Lines', template: lines_template, data: { lines: 3 } },
	]);
	expect(result?.is_error).toBe(false);
	expect(result?.text).toStartWith('Showing view "Lines"');
	expect(result?.text).toContain('{"lines":3}');
	expect(transcript_text(reply)).toBe(
		'Here.\n\n_View "Lines" (template + data recorded)_\n\n After.',
	);
	chat.dispose();
});

test('a view that would be cut is still shown, and the model is told to make it smaller', async () => {
	const template =
		'{#each data.groups as g}{#each g as x}<Text>{x}</Text>{/each}{/each}';

	const group = Array.from({ length: 100 }, (_, i) => i);

	const cases = [
		[5, false],
		[50, true],
	] as const;

	for (const [groups, cut] of cases) {
		const { chat, reply, result } = await build(
			() => ({
				groups: Array.from({ length: groups }, () => group),
			}),
			template,
		);

		expect(reply.views).toHaveLength(1);
		expect(result?.is_error).toBe(false);
		expect(result?.text).toStartWith('Showing view "Lines"');
		expect(result?.text.includes('The view was cut')).toBe(cut);

		if (cut) expect(result?.text).toContain('smaller view');
		chat.dispose();
	}
});

test('a rejected template returns the errors, runs nothing and stores nothing', async () => {
	const { chat, reply, result, scripts } = await build(
		lines,
		'<Text>{globalThis}</Text>',
	);

	expect(scripts).toEqual([]);
	expect(reply.views).toBeUndefined();
	expect(reply.text).toBe('Here. After.');
	expect(result?.is_error).toBe(true);
	expect(result?.text).toStartWith('Template rejected');
	expect(result?.text).toContain('Unknown name "globalThis"');
	chat.dispose();
});

test('bad names, failing scripts, non-JSON and oversized data store nothing', async () => {
	const cases: [() => object | void, string, RegExp][] = [
		[lines, 'bad\nname', /Invalid view name/],
		[
			() => {
				throw new Error('boom');
			},
			'Lines',
			/script failed.*boom/,
		],
		[() => undefined, 'Lines', /JSON value/],
		[() => () => 1, 'Lines', /JSON value/],
		[() => ({ s: 'x'.repeat(70_000) }), 'Lines', /limit is 65536/],
	];

	for (const [run, name, error] of cases) {
		const { chat, reply, result } = await build(
			run,
			lines_template,
			name,
		);

		expect(result?.is_error).toBe(true);
		expect(result?.text).toMatch(error);
		expect(reply.views).toBeUndefined();
		chat.dispose();
	}
});

test('stopping a view script stores neither a view nor a result', async () => {
	const { chat, reply, result } = await build((chat) => chat.stop());
	expect(result).toBeUndefined();
	expect(reply.views).toBeUndefined();
	expect(reply.text).toContain('_Stopped._');
	chat.dispose();
});

test('without a runner the model gets no view port', async () => {
	const { chat, result } = await build();
	expect(result).toBeUndefined();
	chat.dispose();
});

test('restore brings the marker back where the note was', async () => {
	const { chat } = await build(lines);

	const saved = chat.messages.map((m) => ({
		role: m.role,
		text: transcript_text(m),
		views: m.views && JSON.parse(JSON.stringify(m.views)),
	}));

	chat.restore(saved);
	expect(chat.messages[1].text).toBe(
		'Here.\n\n::view(index=0)\n\n After.',
	);
	expect(chat.messages[1].views?.[0].data).toEqual({ lines: 3 });
	chat.dispose();
});

test('transcript_text notes a view once, ignores unknown indexes and notes unmarked views at the end', () => {
	const view = (name: string) => ({ name, template: '', data: null });
	expect(
		transcript_text({
			role: 'assistant',
			text: 'a\n\n::view(index=0)\n\n::view(index=0)\n\n::view(index=5)\n\nz',
			views: [view('One'), view('Two')],
		}),
	).toBe(
		'a\n\n_View "One" (template + data recorded)_\n\nz\n\n_View "Two" (template + data recorded)_',
	);
});
