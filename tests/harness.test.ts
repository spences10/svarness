import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import App from '../src/App.svelte';
import type { ReplayEvent } from '../src/replay';
import type { LiveAgent } from '../src/pi';

test('live prompt shows file activity, streamed text, and provider errors', async () => {
	const first_text = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const prompts: string[] = [];
	const ui = await testRender(App, { width: 80, height: 20, props: { live: {
		label: 'Pi · read only',
		dispose() {},
		async prompt(text, emit) {
			prompts.push(text);
			if (prompts.length > 1) throw new Error('Provider unavailable');
			emit({ read: { id: 'r1', path: 'src/Counter.svelte' } });
			await first_text.promise;
			emit({ text: '## How it works\n\nIt **increments' });
			await release.promise;
			emit({ finished: { id: 'r1', failed: false } });
			emit({ text: '** count.\n\n- Click\n\n```\ncount++;\n```' });
		},
	} satisfies LiveAgent } });
	try {
		await ui.mockInput.typeText('explain the counter');
		ui.mockInput.pressEnter();
		const waiting = await ui.waitForFrame(f => f.includes('Working…') && f.includes('Reading: src/Counter.svelte'));
		expect(waiting).not.toMatch(/You:|Assistant:/);
		first_text.resolve();
		const partial = await ui.waitForFrame(f => f.includes('Reading: src/Counter.svelte') && f.includes('increments'));
		expect(partial).toContain('How it works');
		expect(partial).not.toMatch(/##|\*\*|Working…|Assistant:/);
		release.resolve();
		const completed = await ui.waitForFrame(f => f.includes('Read: src/Counter.svelte') && f.includes('It increments count.') && f.includes('count++;'));
		expect(completed).toContain('Click');
		expect(completed).not.toMatch(/\*\*|```/);
		await ui.mockInput.typeText('explain again');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(f => f.includes('Error: Provider unavailable'));
		expect(prompts).toEqual(['explain the counter', 'explain again']);
	} finally {
		first_text.resolve();
		release.resolve();
		await ui.dispose();
	}
});

test('Markdown headings and TypeScript fence tokens have distinct terminal colours', async () => {
	async function* stream(): AsyncGenerator<ReplayEvent> {
		yield { text: '# Overview\n\n## Usage\n\n```ts\nconst greeting: string = "hello";\n```' };
	}
	const ui = await testRender(App, { width: 80, height: 26, props: { stream } });
	try {
		await ui.mockInput.typeText('demo');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(frame => frame.includes('greeting'));

		// The Tree-sitter worker can finish after the plain code is already on screen.
		const colours = new Map<string, number[]>();
		const deadline = Date.now() + 3000;
		do {
			await ui.renderOnce();
			colours.clear();
			for (const line of ui.captureSpans().lines) {
				for (const span of line.spans) colours.set(span.text.trim(), span.fg.toInts().slice(0, 3));
			}
			if (colours.has('"hello"') && colours.has('const')) break;
			await Bun.sleep(20);
		} while (Date.now() < deadline);

		expect(colours.get('Overview')).toEqual([147, 186, 255]);
		expect(colours.get('Usage')).toEqual([124, 220, 187]);
		expect(colours.get('const')).toEqual([196, 175, 255]);
		expect(colours.get('string')).toEqual([147, 186, 255]);
		expect(colours.get('"hello"')).toEqual([124, 220, 187]);
	} finally {
		await ui.dispose();
	}
});

test('click the counter or activate it with the keyboard', async () => {
	const ui = await testRender(App, { width: 80, height: 22 });
	try {
		const frame = await ui.waitForFrame(f => f.includes('[ +1 ]') && f.includes('Count: 0'));
		const rows = frame.split('\n');
		const y = rows.findIndex(row => row.includes('[ +1 ]'));
		await ui.mockMouse.click(rows[y].indexOf('+1'), y);
		await ui.waitForFrame(f => f.includes('Count: 1'));

		// Click back into the prompt, then navigate to the button.
		await ui.mockMouse.click(4, rows.findIndex(row => row.includes('Type here')));
		ui.mockInput.pressTab();
		ui.mockInput.pressKey(' ');
		await ui.waitForFrame(f => f.includes('Count: 2'));
		ui.mockInput.pressTab();
		await ui.mockInput.typeText('draft');
		await ui.waitForFrame(f => f.includes('draft') && f.includes('Count: 2'));
	} finally {
		await ui.dispose();
	}
});

test('read older output and keep typing while a reply streams', async () => {
	const next_chunk = Promise.withResolvers<void>();
	const finish = Promise.withResolvers<void>();
	async function* stream(): AsyncGenerator<ReplayEvent> {
		yield { text: Array.from({ length: 32 }, (_, i) => `step ${i + 1}\n`).join('') };
		yield { edit: { path: 'hello.ts', patch: '--- a/hello.ts\n+++ b/hello.ts\n@@ -1 +1 @@\n-old_value\n+new_value' } };
		await next_chunk.promise;
		yield { text: 'another line\nyet another line\n' };
		await finish.promise;
		yield { text: 'reply finished' };
	}

	const ui = await testRender(App, { width: 80, height: 22, kittyKeyboard: true, props: { stream } });
	const keys = ui.mockInput;
	try {
		await keys.typeText('first');
		keys.pressEnter({ shift: true });
		await keys.typeText('second');
		keys.pressEnter();
		await ui.waitForFrame(f => f.includes('step 32') && f.includes('F2 expand'));
		keys.pressKey('F2');
		await ui.waitForFrame(f => f.includes('new_value'));
		keys.pressKey('F2');
		keys.pressKey('\x1b[5~'); // Page Up
		await ui.waitForFrame(f => !f.includes('step 32') && f.includes('step '));
		const first_visible = ui.captureCharFrame().match(/step \d+/)?.[0];
		await keys.typeText('next draft');
		next_chunk.resolve();
		await ui.flush();
		expect(ui.captureCharFrame().match(/step \d+/)?.[0]).toBe(first_visible);
		ui.resize(58, 18);
		await keys.typeText('!');
		await ui.waitForFrame(f => f.includes('next draft!') && !f.includes('step 32'));
		keys.pressKey('\x1b[6~'); // Page Down
		keys.pressKey('\x1b[6~');
		finish.resolve();
		await ui.waitForFrame(f => f.includes('reply finished') && f.includes('local replay'));
		for (let i = 0; i < 5; i++) keys.pressKey('\x1b[5~');
		await ui.waitForFrame(f => /first[^\n]*\n\s*second/.test(f));
	} finally {
		next_chunk.resolve();
		finish.resolve();
		await ui.dispose();
	}
});
