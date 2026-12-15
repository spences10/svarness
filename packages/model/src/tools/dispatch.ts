// Which tools a reply offers and which handler runs each call.
import type {
	Tool,
	ToolCall,
	ToolResultMessage,
} from '@earendil-works/pi-ai';
import type { ReplyInput, WorkspaceTools } from '@svarness/domain';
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
	scriptable,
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
	run_change,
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
	tools: (
		input: Pick<ReplyInput, 'widgets' | 'extra_tools'>,
	) => Tool[];
};

// Every built-in tool, by what a reply needs to offer it.
const tool_groups: readonly ToolGroup[] = [
	{
		on: (_, tools) => Boolean(tools),
		tools: ({ extra_tools }) =>
			workspace_tools(extra_tools?.some(scriptable)),
	},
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

function dispatch(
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
		return run_view(call, views, on_tool);

	if (widgets && widget_tool_names.some((name) => name === call.name))
		return run_widget(call, widgets, on_tool);

	if (on_change && change_tool_names.includes(call.name))
		return run_change(call, on_change, on_tool);

	if (on_command && call.name === command_tool_name)
		return run_command_call(call, on_command, on_tool, context);

	if (context && context_tools.some((t) => t.name === call.name))
		return run_context(call, context, on_tool);

	const extra =
		!own_tools(input, tools, docs_dir).some(
			(t) => t.name === call.name,
		) &&
		extra_tools?.find((t) => t.name === call.name && declared(t));

	if (extra) return run_extra(call, extra, signal, on_tool);

	if (tools)
		return run_tool(tools, call, signal, on_tool, context, {
			extra_tools: (extra_tools ?? []).filter(scriptable),
			trace_script: input.trace_script,
		});

	return tool_result(call, 'No workspace tools available.', true);
}

// A call under the extensions' hooks: `before` can block it with a reason
// the model reads, `after` can replace the text the model reads.
async function hooked(
	call: ToolCall,
	{ hooks, signal }: Pick<ReplyInput, 'hooks' | 'signal'>,
	run: () => ToolResultMessage | Promise<ToolResultMessage>,
): Promise<ToolResultMessage> {
	if (!hooks || call.argumentsError !== undefined) return run();
	const seen = { name: call.name, input: call.arguments ?? {} };
	const reason = await hooks.before?.(seen, signal);

	if (reason !== undefined) return tool_result(call, reason, true);
	const result = await run();

	const text = result.content
		.flatMap((block) => (block.type === 'text' ? [block.text] : []))
		.join('\n');

	const replaced = await hooks.after?.(
		seen,
		{ text, is_error: result.isError },
		signal,
	);

	return replaced === undefined
		? result
		: {
				...result,
				content: [
					{ type: 'text', text: replaced },
					...result.content.filter((block) => block.type !== 'text'),
				],
			};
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
	return {
		result: await hooked(call, input, () =>
			dispatch(call, input, on_tool, tools, docs_dir),
		),
	};
}
