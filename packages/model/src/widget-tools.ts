import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { WidgetPort, WidgetSourceInfo } from '@svarness/core';
import { tool_result } from './workspace-tools.ts';

const name_limit = 64;
const value_limit = 4096;
const max_args = 8;

export const widget_tool_names = [
	'watch',
	'read_widget',
	'pin',
	'unwatch',
] as const;

function describe_source({
	name,
	description,
	args,
}: WidgetSourceInfo) {
	const shown = Object.entries(args).map(
		([key, arg]) =>
			`${key}${arg.required ? '' : '?'}: ${arg.description}`,
	);

	return `- ${name}(${shown.join('; ')}): ${description}`;
}

const id_parameters: Tool['parameters'] = {
	type: 'object',
	properties: {
		id: { type: 'integer', description: 'Widget id.' },
	},
	required: ['id'],
	additionalProperties: false,
};

export function widget_tools(
	sources: readonly WidgetSourceInfo[],
): Tool[] {
	return [
		{
			name: 'watch',
			description:
				'Start a live widget in your reply. It keeps updating as its source changes and stays live after your reply ends, until the user stops it. The user can pin it with the pin control in its header or Ctrl+P, so do not tell them to type /pin. You can read its current value later with read_widget instead of running a tool again. Returns the widget id and current value. Sources:\n' +
				sources.map(describe_source).join('\n'),
			parameters: {
				type: 'object',
				properties: {
					source: {
						type: 'string',
						enum: sources.map((s) => s.name),
						description: 'Source name.',
					},
					args: {
						type: 'object',
						description:
							'Source arguments as string values. Use {} when the source takes none.',
						additionalProperties: { type: 'string' },
					},
				},
				required: ['source', 'args'],
				additionalProperties: false,
			},
			constrainedSampling: { type: 'json_schema', strict: 'prefer' },
		},
		{
			name: 'read_widget',
			description:
				'Read the current value of a live widget, with how long ago it last changed.',
			parameters: id_parameters,
			constrainedSampling: { type: 'json_schema', strict: 'prefer' },
		},
		{
			name: 'pin',
			description:
				'Move a live widget out of your reply into the pinned area beside the conversation, where it stays visible while the user scrolls. Pin what the user will want to keep watching. The user can also pin any live widget themselves.',
			parameters: id_parameters,
			constrainedSampling: { type: 'json_schema', strict: 'prefer' },
		},
		{
			name: 'unwatch',
			description:
				'Stop a live widget. It stays in the reply, ended, and leaves the pinned area. Use it only when the user asks to stop a widget or you started one by mistake; never unwatch a widget you just offered, because the user may want to pin it.',
			parameters: id_parameters,
			constrainedSampling: { type: 'json_schema', strict: 'prefer' },
		},
	];
}

function clean(text: string) {
	return (
		!text.includes('\0') && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text)
	);
}

export async function run_widget(
	call: ToolCall,
	widgets: WidgetPort,
	on_tool?: (name: string) => void,
) {
	const args = call.arguments;

	const invalid = (what: string) =>
		tool_result(
			call,
			`Invalid ${call.name} arguments: ${what}.`,
			true,
		);

	if (call.argumentsError !== undefined || !args)
		return invalid('expected an object');
	const keys = Object.keys(args);

	try {
		if (call.name === 'watch') {
			const { source, args: source_args } = args;

			if (
				keys.length !== 2 ||
				typeof source !== 'string' ||
				!source ||
				source.length > name_limit ||
				!source_args ||
				typeof source_args !== 'object' ||
				Array.isArray(source_args)
			)
				return invalid('expected source and an args object');
			const entries = Object.entries(source_args as object);

			if (
				entries.length > max_args ||
				!entries.every(
					([key, value]) =>
						/^\w{1,64}$/.test(key) &&
						typeof value === 'string' &&
						value.length <= value_limit &&
						clean(value),
				)
			)
				return invalid(
					'args must be a few string values without control characters',
				);

			if (!widgets.sources.some((s) => s.name === source))
				return tool_result(
					call,
					`Unknown source "${source.slice(0, name_limit)}". Available: ${widgets.sources.map((s) => s.name).join(', ')}.`,
					true,
				);
			on_tool?.(call.name);

			return tool_result(
				call,
				await widgets.watch(source, Object.fromEntries(entries)),
				false,
			);
		}

		const { id } = args;

		if (
			keys.length !== 1 ||
			typeof id !== 'number' ||
			!Number.isSafeInteger(id) ||
			id < 1
		)
			return invalid('expected one positive integer id');
		on_tool?.(call.name);

		let text: string;

		if (call.name === 'read_widget') text = widgets.read(id);
		else if (call.name === 'pin') text = widgets.pin(id);
		else text = widgets.unwatch(id);

		return tool_result(call, text, false);
	} catch (error) {
		return tool_result(
			call,
			error instanceof Error && error.message
				? error.message.slice(0, 500)
				: `${call.name} failed.`,
			true,
		);
	}
}
