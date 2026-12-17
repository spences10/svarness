import type {
	ExtensionApi,
	ExtensionContext,
	ExtensionJsonObject,
	FilesChangedHandler,
	ToolCallHandler,
	ToolResultHandler,
} from 'svarness';
import create_project from './policy.ts';

type NotificationContext = {
	readonly call_token?: object;
	ui: Pick<ExtensionContext['ui'], 'notify'>;
};

type Hook<
	H extends ToolCallHandler | ToolResultHandler | FilesChangedHandler,
> = (
	input: Parameters<H>[0],
	ctx: NotificationContext,
) => ReturnType<H>;

export type Hooks = {
	tool_call: Hook<ToolCallHandler>;
	tool_result: Hook<ToolResultHandler>;
	files_changed: Hook<FilesChangedHandler>;
};

type ArchitectureApi = Pick<
	ExtensionApi,
	'cwd' | 'trusted' | 'register_tool'
> & {
	helpers: Pick<ExtensionApi['helpers'], 'text'>;
	on<K extends keyof Hooks>(event: K, handler: Hooks[K]): void;
};

export type Architecture = {
	lookup(path: string, topic: string): string | undefined;
	preview(
		before: string,
		input: ExtensionJsonObject,
	): string | undefined;
	inspect(
		path: string,
		propose: (before: string | null) => string | undefined,
	): { block: boolean; text: string } | undefined;
	before_shell(): () => { notes: string[]; issues: string[] };
	unresolved(): string[];
	review_changes?(paths: readonly string[]): string | undefined;
};

function report_text(
	issues: string[],
	notes: string[],
	output: string,
) {
	const advice = notes.length
		? `\n\nArchitecture review:\n${notes.join('\n')}`
		: '';

	if (!issues.length) return advice ? output + advice : undefined;

	return [
		'Architecture review: unresolved changes on disk. The command has already run.',
		...issues,
		'Fix the source of the change. For generated code, update the generator, regenerate and verify the public API. If you cannot resolve it, report what remains.',
		`Tool output:\n${output}${advice}`,
	].join('\n');
}

export default function architecture(api: ArchitectureApi) {
	if (!api.trusted()) return;
	const project = create_project(api.cwd);

	const reports = new WeakMap<
		object,
		ReturnType<Architecture['before_shell']>
	>();

	let last_notice = '';

	api.register_tool({
		name: 'review_architecture',
		description:
			'Before adding or moving code, find existing owners and sibling files. Give a proposed source path and topic words (e.g. "queue steering"). Inspect the matches and callers. If an edit hits a size limit, review what should move and check the destination too.',
		parameters: {
			type: 'object',
			properties: {
				path: { type: 'string' },
				topic: { type: 'string' },
			},
			required: ['path', 'topic'],
			additionalProperties: false,
		},
		async run(input) {
			if (!api.trusted())
				return { text: 'Project trust required.', is_error: true };
			const topic = api.helpers.text(input.topic).trim();

			const text =
				topic && project.lookup(api.helpers.text(input.path), topic);

			if (!text)
				return {
					text: 'Give a project source path and topic.',
					is_error: true,
				};

			return { text };
		},
	});

	api.on('tool_call', ({ name, input }, { call_token = input }) => {
		if (!api.trusted()) return;

		if (name === 'run_command') {
			reports.set(call_token, project.before_shell());

			return;
		}

		if (name !== 'edit_file' && name !== 'write_file') return;

		const result = project.inspect(
			api.helpers.text(input.path),
			(before) => {
				if (name === 'write_file')
					return api.helpers.text(input.contents);

				if (before !== null) return project.preview(before, input);
			},
		);

		if (result?.block) return { block: true, reason: result.text };

		reports.set(call_token, () => ({
			notes: result?.text ? [result.text] : [],
			issues: project.unresolved(),
		}));
	});

	api.on('tool_result', ({ name, input, text, is_error }, ctx) => {
		const call_token = ctx.call_token ?? input;
		const report = reports.get(call_token);
		reports.delete(call_token);

		if (
			!report ||
			!api.trusted() ||
			(is_error && name !== 'run_command')
		)
			return;
		const { issues, notes } = report();
		const notice = issues[0]?.split('\n')[0] ?? '';

		if (notice && notice !== last_notice)
			ctx.ui.notify(`Architecture review: ${notice}`);
		last_notice = notice;
		const replacement = report_text(issues, notes, text);

		if (replacement) return { text: replacement };
	});

	api.on('files_changed', ({ files }) => {
		if (!api.trusted()) return;
		const issues = project.unresolved();
		const note = project.review_changes?.(files);

		if (issues.length)
			issues.unshift('*Unresolved architecture review*');

		if (note) issues.push(note);

		if (issues.length) return issues.join('\n');
	});
}
