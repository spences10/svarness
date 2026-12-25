import type { Step } from './step.ts';

export const sidecar: Step = async (ctx) => {
	const { say, run, head, next, tools, unavailable } = ctx;
	const { signal, context } = ctx.input;
	await head();

	if (!context) return unavailable('The context sidecar');

	const code =
		"return await tools.workspace.read({path:'CHANGELOG.md'})";

	const text = await run(
		'codemode',
		() => tools.codemode(code, signal),
		{ code },
	);

	await say(
		'Codemode returned a long page of `CHANGELOG.md`. The sidecar stores the result locally and sends the model a preview.\n\n',
	);

	const stored = context.capture({
		tool: 'codemode',
		summary: 'codemode',
		text,
	});

	await say(
		`Stored as source \`${stored.id}\`: ${stored.bytes} bytes, ${stored.lines} lines, ${stored.chunks} chunks.\n\nSearching it for the stale widgets bug.\n\n`,
	);

	const hit = await run('context_search', async () => {
		const [first] = context.search('stale widgets branch', 3);

		return first
			? `chunk ${first.ordinal} (${first.title}): ${first.snippet.replace(/\s+/g, ' ')}`
			: 'No matches.';
	});

	await say(
		[
			hit.startsWith('chunk') ? `> ${hit}` : hit,
			'',
			'`context_get` reads whole chunks when a snippet is not enough.',
			'',
			'Try: `/settings` (F2) has a Context sidecar switch. With it off, long results show their beginning and end.',
			'',
			'When the whole conversation outgrows the window, a live model summarises the older turns (Compact automatically in F2, or `/compact`). The offline demo has no model to write a summary.',
			'',
			next(),
		].join('\n'),
	);
};
