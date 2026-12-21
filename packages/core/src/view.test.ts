import type {
	ChatModel,
	ToolOutcome,
	ViewRunner,
} from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { Conversation, transcript_text } from './index.ts';

const lines_template = '<Text>{data.lines} lines</Text>';

function building(template = lines_template, name = 'Lines') {
	const results: ToolOutcome[] = [];

	const model: ChatModel = {
		async reply({ on_event, views }) {
			on_event({ type: 'text', delta: 'Here.' });

			if (views)
				results.push(await views.create(name, template, 'return x'));
			on_event({ type: 'text', delta: ' After.' });
		},
	};

	return { model, results };
}

function runner(value: unknown = { lines: 3 }) {
	const scripts: string[] = [];

	const views: ViewRunner = {
		async run(script) {
			scripts.push(script);

			return value;
		},
	};

	return { views, scripts };
}

test('create_view runs the script, stores the view and appends a marker', async () => {
	const { model, results } = building();
	const { views, scripts } = runner();
	const chat = new Conversation({ model, views });
	await chat.send('go');
	const reply = chat.messages[1];
	expect(scripts).toEqual(['return x']);
	expect(reply.text).toBe('Here.\n\n::view(index=0)\n\n After.');
	expect(reply.views).toEqual([
		{ name: 'Lines', template: lines_template, data: { lines: 3 } },
	]);
	expect(results[0].is_error).toBe(false);
	expect(results[0].text).toStartWith('Showing view "Lines"');
	expect(results[0].text).toContain('{"lines":3}');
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
		const { model, results } = building(template);

		const { views } = runner({
			groups: Array.from({ length: groups }, () => group),
		});

		const chat = new Conversation({ model, views });
		await chat.send('go');
		expect(chat.messages[1].views).toHaveLength(1);
		expect(results[0].is_error).toBe(false);
		expect(results[0].text).toStartWith('Showing view "Lines"');
		expect(results[0].text.includes('The view was cut')).toBe(cut);

		if (cut) expect(results[0].text).toContain('smaller view');
		chat.dispose();
	}
});

test('a rejected template returns the errors, runs nothing and stores nothing', async () => {
	const { model, results } = building('<Text>{globalThis}</Text>');
	const { views, scripts } = runner();
	const chat = new Conversation({ model, views });
	await chat.send('go');
	expect(scripts).toEqual([]);
	expect(chat.messages[1].views).toBeUndefined();
	expect(chat.messages[1].text).toBe('Here. After.');
	expect(results[0].is_error).toBe(true);
	expect(results[0].text).toStartWith('Template rejected');
	expect(results[0].text).toContain('Unknown name "globalThis"');
	chat.dispose();
});

test('bad names, failing scripts, non-JSON and oversized data store nothing', async () => {
	const cases: [ViewRunner, string, RegExp][] = [
		[runner().views, 'bad\nname', /Invalid view name/],
		[
			{
				run: async () => {
					throw new Error('boom');
				},
			},
			'Lines',
			/script failed.*boom/,
		],
		[{ run: async () => undefined }, 'Lines', /JSON value/],
		[runner(() => 1).views, 'Lines', /JSON value/],
		[
			runner({ s: 'x'.repeat(70_000) }).views,
			'Lines',
			/limit is 65536/,
		],
	];

	for (const [views, name, error] of cases) {
		const { model, results } = building(lines_template, name);
		const chat = new Conversation({ model, views });
		await chat.send('go');
		expect(results[0].is_error).toBe(true);
		expect(results[0].text).toMatch(error);
		expect(chat.messages[1].views).toBeUndefined();
		chat.dispose();
	}
});

test('without a runner the model gets no view port', async () => {
	const { model, results } = building();
	const chat = new Conversation({ model });
	await chat.send('go');
	expect(results).toEqual([]);
	chat.dispose();
});

test('restore brings the marker back where the note was', async () => {
	const { model } = building();
	const chat = new Conversation({ model, views: runner().views });
	await chat.send('go');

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
