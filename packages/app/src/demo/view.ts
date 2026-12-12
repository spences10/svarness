import type { Step } from './step.ts';

const sample_limit = 12;

// What the scripted model sends to create_view in the view step.
export const tour_view = {
	name: 'workspace-files',
	script: [
		"const listing = await tools.list({path: '.'});",
		`const names = listing.split('\\n').filter((n) => n && !n.endsWith('/') && !n.startsWith('[')).slice(0, ${sample_limit});`,
		'const files = [];',
		'for (const name of names) {',
		'\tconst text = await tools.read({path: name});',
		"\tconst lines = text.split('\\n').length - (text.endsWith('\\n') ? 1 : 0);",
		'\tfiles.push({ name, lines, kb: Math.round(text.length / 102.4) / 10 });',
		'}',
		'files.sort((a, b) => b.lines - a.lines);',
		'return {',
		'\tfiles,',
		'\trows: files.map((f) => ({ label: f.name, value: f.lines })),',
		'\tsmall: files.filter((f) => f.lines < 100).length,',
		'\ttotal: files.reduce((sum, f) => sum + f.lines, 0),',
		'};',
	].join('\n'),
	template: [
		'<Box gap={1}>',
		'\t<Text bold>{data.files.length} files, {data.total} lines</Text>',
		'\t<Chart title="Lines per file" type="bar" rows={data.rows} />',
		'\t<Box>',
		'\t\t{#each data.files as f}',
		'\t\t\t<Text pre>{f.name.padEnd(18, " ")}<Span fg="#888888">{f.lines} lines · {f.kb} KB</Span></Text>',
		'\t\t{/each}',
		'\t</Box>',
		'\t<Progress value={data.small} max={data.files.length} label="files under 100 lines" />',
		'</Box>',
	].join('\n'),
};

export const view: Step = async (ctx) => {
	const { say, tool, head, next, unavailable } = ctx;
	const { views } = ctx.input;
	await head();

	if (!views) return unavailable('Views');
	await say(
		'I run a script in a read-only sandbox. A template lays out the results without running arbitrary code.\n\n',
	);

	const { name, template, script } = tour_view;

	const result = await tool('create_view', () =>
		views.create(name, template, script),
	);

	if (result.is_error) return say(`${result.text}\n\n${next()}`);

	await say(
		[
			`The script counted lines in up to ${sample_limit} files at the workspace root. The template used \`Box\`, \`Text\`, \`Chart\` and \`Progress\`.`,
			'',
			'Ask `make a view` again to refresh the sample. The greeting edit changes the text of `greet.ts` but not its line count.',
			'',
			next(),
		].join('\n'),
	);
};
