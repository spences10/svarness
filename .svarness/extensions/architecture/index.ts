import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ExtensionApi, ExtensionJsonObject } from 'svarness';

// The project supplies the analysis, not the terminal or the model.
export type Architecture = {
	lookup(path: string, topic: string): string | undefined;
	inspect(
		path: string,
		propose: (before: string | null) => string | undefined,
	): { block: boolean; text: string } | undefined;
	before_shell(): () => { notes: string[]; issues: string[] };
	unresolved(): string[];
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

// Preview only unambiguous edits. The host still validates and writes.
function preview(
	before: string | null,
	old_text: string,
	new_text: string,
) {
	if (before === null || !old_text) return;
	const parts = before.split(old_text);

	if (parts.length === 2) return parts.join(new_text);
}

export default async function architecture(api: ExtensionApi) {
	if (!api.trusted()) return;
	const path = join(api.cwd, '.svarness', 'architecture.ts');

	const config: { default: (root: string) => Architecture } =
		await import(pathToFileURL(path).href);

	const project = config.default(api.cwd);

	const reports = new WeakMap<
		ExtensionJsonObject,
		ReturnType<Architecture['before_shell']>
	>();

	let last_notice = '';

	api.register_tool({
		name: 'review_architecture',
		description:
			'Before adding or moving code, find existing owners and sibling files. Give a proposed source path and topic words (e.g. "queue steering"). Inspect the matches before choosing a home.',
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

	api.on('tool_call', ({ name, input }) => {
		if (!api.trusted()) return;

		if (name === 'run_command') {
			reports.set(input, project.before_shell());

			return;
		}

		if (name !== 'edit_file' && name !== 'write_file') return;

		const result = project.inspect(
			api.helpers.text(input.path),
			(before) => {
				if (name === 'write_file')
					return api.helpers.text(input.contents);

				return preview(
					before,
					api.helpers.text(input.old_text),
					api.helpers.text(input.new_text),
				);
			},
		);

		if (result?.block) return { block: true, reason: result.text };

		reports.set(input, () => ({
			notes: result?.text ? [result.text] : [],
			issues: project.unresolved(),
		}));
	});

	api.on('tool_result', ({ name, input, text, is_error }, ctx) => {
		const report = reports.get(input);
		reports.delete(input);

		if (
			!report ||
			!api.trusted() ||
			(is_error && name !== 'run_command')
		)
			return;
		const { issues, notes } = report();
		// Shell-only turns don't receive a files_changed callback.
		const notice = issues[0]?.split('\n')[0] ?? '';

		if (notice && notice !== last_notice)
			ctx.ui.notify(`Architecture review: ${notice}`);
		last_notice = notice;
		const replacement = report_text(issues, notes, text);

		if (replacement) return { text: replacement };
	});

	api.on('files_changed', () => {
		if (!api.trusted()) return;
		const issues = project.unresolved();

		if (issues.length)
			return ['*Unresolved architecture review*', ...issues].join(
				'\n',
			);
	});
}
