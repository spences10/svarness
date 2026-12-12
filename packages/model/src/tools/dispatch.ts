// Which tools a reply offers and which handler runs each call.
import type {
	Tool,
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import type {
	ExtraTool,
	ExtraToolResult,
	HookedCall,
	ReplyInput,
	WorkspaceTools,
} from '@svarness/core';
import {
	command_tool,
	command_tool_name,
	run_command_call,
} from './command.ts';
import { docs_tool_name, docs_tools, run_docs } from './docs.ts';
import {
	declared,
	extra_tool_definitions,
	run_extra,
} from './extra.ts';
import {
	recall_tool_name,
	recall_tools,
	run_recall,
} from './recall.ts';
import { run_view, view_tools } from './view.ts';
import {
	run_widget,
	widget_tool_names,
	widget_tools,
} from './widget.ts';
import {
	change_tool_names,
	change_tools,
	context_tools,
	run_change_call,
	run_context,
	run_tool,
	tool_result,
	workspace_tools,
} from './workspace.ts';

type ToolGroup = {
	// Whether a reply offers the group.
	on: (
		input: ReplyInput,
		tools?: WorkspaceTools,
		docs_dir?: string,
	) => boolean;
	tools: (input: Pick<ReplyInput, 'widgets'>) => Tool[];
};

// Every built-in tool, by what a reply needs to offer it.
const tool_groups: readonly ToolGroup[] = [
	{ on: (_, tools) => Boolean(tools), tools: () => workspace_tools },
	{
		on: (input) => Boolean(input.on_change),
		tools: () => change_tools,
	},
	{
		on: (input) => Boolean(input.on_command),
		tools: () => [command_tool],
	},
	{
		on: (input) => Boolean(input.context),
		tools: () => context_tools,
	},
	{
		on: (input) => Boolean(input.widgets),
		tools: ({ widgets }) => widget_tools(widgets?.sources ?? []),
	},
	{ on: (input) => Boolean(input.views), tools: () => view_tools },
	{ on: (input) => Boolean(input.recall), tools: () => recall_tools },
	{
		on: (_, _tools, docs_dir) => Boolean(docs_dir),
		tools: () => docs_tools,
	},
];

// The name of every built-in tool a reply can offer; extensions add more.
export const built_in_tool_names: readonly string[] =
	tool_groups.flatMap((group) =>
		group.tools({}).map((tool) => tool.name),
	);

// The built-in tools this reply offers.
function own_tools(
	input: ReplyInput,
	tools?: WorkspaceTools,
	docs_dir?: string,
): Tool[] {
	return tool_groups.flatMap((group) =>
		group.on(input, tools, docs_dir) ? group.tools(input) : [],
	);
}

export function offered_tools(
	input: ReplyInput,
	tools?: WorkspaceTools,
	docs_dir?: string,
): Tool[] {
	const own = own_tools(input, tools, docs_dir);

	return [
		...own,
		...extra_tool_definitions(input.extra_tools ?? [], own),
	];
}

async function dispatch(
	call: ToolCall,
	input: ReplyInput,
	on_tool: (name: string) => void,
	tools?: WorkspaceTools,
	docs_dir?: string,
) {
	const {
		on_change,
		on_command,
		context,
		widgets,
		views,
		recall,
		signal,
		extra_tools,
	} = input;

	if (docs_dir && call.name === docs_tool_name)
		return run_docs(call, docs_dir, on_tool);

	if (recall && call.name === recall_tool_name)
		return run_recall(call, recall, on_tool);

	if (views && call.name === 'create_view')
		return run_view(call, views, signal, on_tool);

	if (widgets && widget_tool_names.some((name) => name === call.name))
		return run_widget(call, widgets, on_tool);

	if (on_change && change_tool_names.includes(call.name))
		return run_change_call(call, on_change, on_tool);

	if (on_command && call.name === command_tool_name)
		return run_command_call(call, on_command, on_tool, context);

	if (context && context_tools.some((t) => t.name === call.name))
		return run_context(call, context, on_tool);

	const extra =
		!own_tools(input, tools, docs_dir).some(
			(t) => t.name === call.name,
		) &&
		declared(extra_tools ?? []).find((t) => t.name === call.name);

	if (extra) {
		if (call.argumentsError !== undefined || !call.arguments)
			return tool_result(
				call,
				`Invalid ${call.name} arguments: expected an object.`,
				true,
			);
		on_tool(call.name);

		return run_extra(extra, call.arguments, signal, call.id);
	}

	if (tools)
		return run_tool(
			tools,
			call,
			signal,
			on_tool,
			context,
			call.name === 'codemode' ? scriptable(input) : undefined,
		);

	return tool_result(call, 'No workspace tools available.', true);
}

// The same policy applies to a model call and each extension tool a script calls.
async function hooked<T extends ToolResultMessage | ExtraToolResult>(
	call: HookedCall,
	{ hooks, signal }: Pick<ReplyInput, 'hooks' | 'signal'>,
	run: () => Promise<T>,
): Promise<T | ExtraToolResult> {
	if (!hooks) return run();
	const reason = await hooks.before?.(call, signal);

	if (reason !== undefined) return { text: reason, is_error: true };
	const result = await run();

	const output =
		'content' in result
			? {
					text: result.content
						.flatMap((block) =>
							block.type === 'text' ? [block.text] : [],
						)
						.join('\n'),
					is_error: result.isError,
				}
			: { text: result.text, is_error: !!result.is_error };

	const text = await hooks.after?.(call, output, signal);

	if (text === undefined) return result;

	if ('content' in result)
		return {
			...result,
			content: [
				{ type: 'text', text },
				...result.content.filter((block) => block.type !== 'text'),
			],
		};

	return { ...result, text };
}

function scriptable({
	extra_tools = [],
	hooks,
}: ReplyInput): ExtraTool[] {
	const tools = extra_tools.filter(
		(tool) => tool.codemode !== undefined,
	);

	if (!hooks) return tools;

	return tools.map((tool) => ({
		...tool,
		run: (input, signal) =>
			hooked({ name: tool.name, input }, { hooks, signal }, () =>
				run_extra(tool, input, signal),
			),
	}));
}

// Runs a call. Every tool result the model reads passes here, so this is
// where the extensions' hooks apply.
export async function run_call(
	call: ToolCall,
	input: ReplyInput,
	on_tool: (name: string) => void,
	tools?: WorkspaceTools,
	docs_dir?: string,
) {
	const run = () => dispatch(call, input, on_tool, tools, docs_dir);

	const output =
		call.argumentsError !== undefined
			? await run()
			: await hooked(
					{ name: call.name, input: call.arguments ?? {} },
					input,
					run,
				);

	if ('content' in output) return { result: output };

	return {
		result: tool_result(
			call,
			output.text,
			!!output.is_error,
			output.images?.map(({ data, mime }) => ({
				type: 'image',
				data,
				mimeType: mime,
			})),
		),
	};
}
