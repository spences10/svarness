export type ArgSpec = {
	type: 'string' | 'number' | 'enum';
	values?: readonly string[];
	required?: boolean;
	default?: string | number;
};

export type DirectiveSpec = {
	name: string;
	kind: 'inline' | 'leaf' | 'container';
	description: string;
	args: Record<string, ArgSpec>;
	body?: string;
	example: string;
	internal?: boolean;
};

const list = [
	{
		name: 'status',
		kind: 'inline',
		description: 'A coloured status badge.',
		args: {
			kind: {
				type: 'enum',
				values: ['info', 'success', 'warning', 'danger'],
				default: 'info',
			},
		},
		example: ':status[Passed](kind=success)',
	},
	{
		name: 'key',
		kind: 'inline',
		description: 'A key or keyboard shortcut.',
		args: {},
		example: ':key[Ctrl+P]',
	},
	{
		name: 'file',
		kind: 'inline',
		description: 'A link to preview a file.',
		args: { path: { type: 'string', required: true } },
		example: ':file[config](path="src/config.ts")',
	},
	{
		name: 'callout',
		kind: 'container',
		description: 'A highlighted note.',
		args: {
			kind: {
				type: 'enum',
				values: ['info', 'tip', 'warning', 'danger'],
				default: 'info',
			},
		},
		body: 'markdown',
		example:
			':::callout(kind=tip)\nRun the tests before you commit.\n:::',
	},
	{
		name: 'chart',
		kind: 'container',
		description: 'A bar chart or sparkline of labelled numbers.',
		args: {
			type: {
				type: 'enum',
				values: ['bar', 'sparkline'],
				default: 'bar',
			},
			title: { type: 'string' },
		},
		body: 'a 2-column markdown table (label | number) or a list of `label: number`',
		example:
			':::chart(type=bar, title="Tests per package")\n- core: 24\n- model: 18\n:::',
	},
	{
		name: 'tree',
		kind: 'container',
		description: 'A file tree. Names ending in / are folders.',
		args: { title: { type: 'string' } },
		body: 'a nested markdown list',
		example:
			':::tree(title=src)\n- lib/\n  - util.ts\n- main.ts\n:::',
	},
	{
		name: 'progress',
		kind: 'leaf',
		description: 'A progress bar.',
		args: {
			value: { type: 'number', required: true },
			max: { type: 'number', default: 100 },
			label: { type: 'string' },
		},
		example: '::progress(value=3, max=5, label="Steps done")',
	},
	{
		name: 'details',
		kind: 'container',
		description:
			'Collapsed detail the reader can open. Use it for long output.',
		args: { summary: { type: 'string', required: true } },
		body: 'markdown',
		example:
			':::details(summary="Full log")\nThe long text goes here.\n:::',
	},
	{
		name: 'usage',
		kind: 'leaf',
		description: 'Live token, request and cost totals.',
		args: {
			scope: {
				type: 'enum',
				values: ['session', 'workspace'],
				default: 'session',
			},
		},
		example: '::usage(scope=session)',
	},
	{
		name: 'change',
		kind: 'leaf',
		description: 'The diff of the Nth file change of this reply.',
		args: { index: { type: 'number', required: true } },
		example: '::change(index=0)',
		internal: true,
	},
	{
		name: 'check',
		kind: 'leaf',
		description: 'The result of the check run after the edits.',
		args: {},
		example: '::check',
		internal: true,
	},
	{
		name: 'thinking',
		kind: 'leaf',
		description: 'The Nth thinking block in this reply.',
		args: { index: { type: 'number', required: true } },
		example: '::thinking(index=0)',
		internal: true,
	},
	{
		name: 'read',
		kind: 'leaf',
		description: 'The Nth file read in this reply.',
		args: { index: { type: 'number', required: true } },
		example: '::read(index=0)',
		internal: true,
	},
	{
		name: 'command',
		kind: 'leaf',
		description:
			'The Nth shell command of this reply and its output.',
		args: { index: { type: 'number', required: true } },
		example: '::command(index=0)',
		internal: true,
	},
	{
		name: 'widget',
		kind: 'leaf',
		description: 'A live widget pinned in this reply.',
		args: { id: { type: 'number', required: true } },
		example: '::widget(id=1)',
		internal: true,
	},
	{
		name: 'skill',
		kind: 'leaf',
		description: 'A skill the model loaded in this reply.',
		args: { name: { type: 'string', required: true } },
		example: '::skill(name="release")',
		internal: true,
	},
	{
		name: 'view',
		kind: 'leaf',
		description: 'A view the model built in this reply.',
		args: { index: { type: 'number', required: true } },
		example: '::view(index=0)',
		internal: true,
	},
] as const satisfies readonly DirectiveSpec[];

type Directive = (typeof list)[number];

export type DirectiveName = Directive['name'];

export type InternalDirectiveName = Extract<
	Directive,
	{ internal: true }
>['name'];

export const specs: readonly DirectiveSpec[] = list;

export const find_spec = (name: unknown) =>
	typeof name === 'string'
		? specs.find((spec) => spec.name === name)
		: undefined;
