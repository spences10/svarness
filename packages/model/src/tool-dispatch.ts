// Which tools a reply offers and which handler runs each call.
import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import type { ReplyInput, WorkspaceTools } from '@svarness/core';
import {
	run_skill,
	skill_tool_name,
	skill_tools,
	skills_for_model,
	type AgentContext,
} from './agent-context';
import {
	command_tool,
	command_tool_name,
	run_command_call,
} from './command-tool';
import { docs_tool_name, docs_tools, run_docs } from './docs-tool';
import { run_view, view_tools } from './view-tools';
import {
	run_widget,
	widget_tool_names,
	widget_tools,
} from './widget-tools';
import {
	change_tool_names,
	change_tools,
	context_tools,
	run_change,
	run_context,
	run_tool,
	tool_result,
	workspace_tools,
} from './workspace-tools';

export function offered_tools(
	input: ReplyInput,
	tools?: WorkspaceTools,
	docs_dir?: string,
	agent?: AgentContext,
): Tool[] {
	const { on_change, on_command, context, widgets, views, rules } =
		input;

	return [
		...(tools ? workspace_tools : []),
		...(on_change ? change_tools(rules) : []),
		...(on_command ? [command_tool(rules)] : []),
		...(context ? context_tools : []),
		...(widgets ? widget_tools(widgets.sources) : []),
		...(views ? view_tools : []),
		...(docs_dir ? docs_tools : []),
		...(agent && skills_for_model(agent).length ? skill_tools : []),
	];
}

export function run_call(
	call: ToolCall,
	input: ReplyInput,
	on_tool: (name: string) => void,
	tools?: WorkspaceTools,
	docs_dir?: string,
	// The skills the model may load, and a way to show that one was.
	skills?: { context: AgentContext; on_skill(name: string): void },
) {
	const { on_change, on_command, context, widgets, views, signal } =
		input;

	if (docs_dir && call.name === docs_tool_name)
		return run_docs(call, docs_dir, on_tool);

	if (skills && call.name === skill_tool_name)
		return run_skill(call, skills.context, on_tool, (name) =>
			skills.on_skill(name),
		);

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

	if (tools) return run_tool(tools, call, signal, on_tool, context);

	return tool_result(call, 'No workspace tools available.', true);
}
