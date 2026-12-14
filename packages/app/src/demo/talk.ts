import type { Step } from './step.ts';

export const components: Step = async ({ say, head, next, num }) => {
	await head();
	await say(
		[
			'Replies are Markdown: _emphasis_, *strong*, `inline code` and highlighted code. Click [Svelte](https://svelte.dev) to open the browser or [greet.ts](greet.ts) to preview a file. In the terminal, [README.md](README.md) opens rendered; Tab shows its source.',
			'',
			'```ts',
			'export function greet(name: string) {',
			'\treturn `Hello, ${name}!`;',
			'}',
			'```',
			'',
			'Components are _directives_ the model writes inline. They only carry data, never code. If the model opens a chart with `::chart` instead of `:::chart`, the closing `:::` still turns it into a chart.',
			'',
			':::callout(kind=tip)',
			'This callout, the chart, tree and progress bar below are all live components.',
			':::',
			'',
			':::chart(type=bar, title="Tests per package")',
			'| package | tests |',
			'|---|--:|',
			'| core | 14 |',
			'| model | 21 |',
			'| history | 8 |',
			'| views | 17 |',
			':::',
			'',
			':::tree(title="Tour workspace")',
			'- README.md',
			'- CHANGELOG.md',
			'- greet.ts',
			'- greet.test.ts',
			':::',
			'',
			`::progress(value=1, max=${num('providers')}, label="Tour steps")`,
			'',
			':::details(summary="How the tour works")',
			'Only the model is scripted. Files, widgets and storage are real, in a temporary folder.',
			':::',
			'',
			'Usage so far, read live from telemetry:',
			'',
			'::usage(scope=session)',
			'',
			'Try: click the details line to open it, and press PgUp to scroll back to the chart. A "Jump to bottom" pill appears; click it or press Ctrl+End to follow the conversation again.',
			'',
			next(),
		].join('\n'),
	);
};

export const web: Step = async ({ say, head, next }) => {
	await head();
	await say(
		[
			'`/web` starts a page on `127.0.0.1` that mirrors this session. I do not start it for you.',
			'',
			'- The same conversation, live: send messages, stop a reply, undo, answer a question.',
			'- The page follows `/theme`, including extension colours, fonts and syntax styles. Type to filter the list. Enter chooses a match, never sends the filter. Esc closes it.',
			'- Built-in themes italicise keywords and comments and show function names in bold.',
			'- The composer grows with a long draft, up to a third of the window, and its top border counts the lines out of view.',
			'- Pinned widgets sit in a panel at the top right, and the Thinking block opens with a click.',
			'- Relative links in replies, like [greet.ts](greet.ts), open a read-only view of that workspace file.',
			'- Views draw in sandboxed frames that cannot read the page or its token.',
			'- `#/usage` on that page charts usage and tool time.',
			'- In a live session, select a tool call in Trace to see its arguments highlighted as JSON.',
			'',
			'Try: type `/web`, open the link on this machine, and send `usage` from the browser.',
			'',
			next(),
		].join('\n'),
	);
};

export const usage: Step = async ({ say, head, next }) => {
	await head();
	await say(
		[
			'Every reply ends with a usage line: tokens, cost and time for its requests. This tour reports scripted numbers, so they grow as you go.',
			'',
			"The footer shows how full the context is: the last request's input against the model's window, here a scripted 128k. It turns to the warning colour from 80%. With a real model, F2 → Context and compaction sets the window per model. Each `/context` bar shows one part’s share of the last request.",
			'',
			'`/session` shows your ID. Outside the demo, give that ID to another live session on this machine to message you across workspaces.',
			'',
			'`/usage` charts tokens and tool calls. Expand This workspace for totals and failures. `/watch usage scope=workspace` pins the workspace totals shown here:',
			'',
			'::usage(scope=workspace)',
			'',
			'Try: `/observability` opens the standalone dashboard. Choose Current session to inspect turns, tools, events and context. `/observability tui` opens the terminal timeline. Ctrl+P pins it. F2 → Widget width adjusts the column. `/observability 7d` shows the weekly report.',
			'',
			next(),
		].join('\n'),
	);
};
