import type {
	ChatMessage,
	ToolUsage,
	UsageSummary,
	UsageTotals,
} from '@svarness/domain';
import { context_meter, last_request } from '@svarness/rules';
import {
	agent_usage_text,
	compact,
	scope_label,
	side_usage_text,
	usage_totals_text,
	type NoticeLine,
	type NoticePart,
} from '@svarness/presentation';
import type { AppServices } from './services.ts';

const tool_parts = (tools: ToolUsage[]): NoticePart[] =>
	tools.map(({ name, calls, errors, avg_ms }, i) => ({
		text: `${i ? ', ' : ''}${name} x${calls}${errors ? ` (${errors} failed)` : ''} ${avg_ms}ms`,
		role: errors ? 'failure' : undefined,
	}));

const model_name = (
	provider?: string | null,
	model?: string | null,
) => [provider, model].filter(Boolean).join('/') || 'Unknown model';

// A snapshot: live ::usage totals would drift away from these charts.
export function usage_notice(
	services: Pick<
		AppServices,
		'usage' | 'session_name' | 'usage_models'
	>,
	messages: readonly ChatMessage[] = [],
): NoticeLine[] {
	const { totals, tools, side, agents } = services.usage('session');
	const models = services.usage_models?.() ?? [];
	const last = last_request(messages);
	const meter = context_meter(messages);
	const name = services.session_name?.();

	const lines: NoticeLine[] = [
		[
			{ text: scope_label('session'), role: 'heading' },
			{ text: ` · ${usage_totals_text(totals)}` },
		],
	];

	const identity = [
		name,
		last?.model && model_name(last.provider, last.model),
	].filter(Boolean);

	if (identity.length) lines.push([{ text: identity.join(' · ') }]);

	if (meter)
		lines.push({
			directive: 'progress',
			args: {
				label: `Context ${compact(meter.used)}/${compact(meter.window)}`,
				value: meter.used,
				max: meter.window,
			},
		});

	const writes = models.reduce(
		(sum, m) => sum + m.cache_write_tokens,
		0,
	);

	lines.push(...token_charts(totals, writes));

	if (models.length && totals.cost_usd > 0)
		lines.push({
			directive: 'chart',
			args: { title: 'Cost by model (USD)' },
			body: models.map(
				(m) =>
					`${model_name(m.provider, m.model)}: ${m.cost_usd.toFixed(6)}`,
			),
		});

	if (tools.length)
		lines.push(
			{
				directive: 'chart',
				args: { title: 'Top tools · calls' },
				body: tools.map((t) => `${t.name}: ${t.calls}`),
			},
			tool_parts(tools),
		);

	if (side)
		lines.push([
			{ text: `Side requests · ${side_usage_text(side)}` },
		]);

	if (agents?.length)
		lines.push({
			directive: 'details',
			args: { summary: `Agents (${agents.length})` },
			body: agents
				.map((a) => `Agent · ${agent_usage_text(a)}`)
				.join('\n'),
		});
	lines.push(workspace_details(services.usage('workspace')));

	return lines;
}

function token_charts(
	{
		input_tokens: input,
		output_tokens: output,
		cache_read_tokens: reads,
	}: UsageTotals,
	writes: number,
) {
	const prompt = input + reads + writes;
	const lines: NoticeLine[] = [];

	if (prompt)
		lines.push({
			directive: 'progress',
			args: { label: 'Cache hits', value: reads, max: prompt },
		});

	if (prompt || output)
		lines.push({
			directive: 'chart',
			args: { title: 'Tokens' },
			body: [
				`Input: ${input}`,
				`Cache read: ${reads}`,
				...(writes ? [`Cache write: ${writes}`] : []),
				`Output: ${output}`,
			],
		});

	return lines;
}

function workspace_details({
	totals,
	side,
	tools,
}: UsageSummary): NoticeLine {
	const rows = [usage_totals_text(totals)];

	if (side) rows.push(`Side requests · ${side_usage_text(side)}`);

	if (tools.length)
		rows.push(
			`Top tools · ${tool_parts(tools)
				.map((p) => p.text)
				.join('')}`,
		);

	return {
		directive: 'details',
		args: { summary: scope_label('workspace') },
		body: rows.join('\n'),
	};
}
