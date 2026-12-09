import {
	agent_usage_text,
	money,
	scope_label,
	seconds,
	side_usage_text,
	tokens_text,
} from '@svarness/view';
import type { AppServices } from './services.ts';

// The /usage message: this session and this workspace.
export function usage_text(services: AppServices) {
	return (['session', 'workspace'] as const)
		.map((scope) => {
			const {
				totals: t,
				tools,
				masked,
				side,
				agents,
			} = services.usage(scope);

			const top = tools
				.map(
					(x) =>
						`${x.name} x${x.calls}${x.errors ? ` (${x.errors} failed)` : ''} ${x.avg_ms}ms`,
				)
				.join(', ');

			return (
				`${scope_label(scope)} · ` +
				`${t.turns} turns · ${t.requests} requests · ${t.tools} tool calls` +
				(t.tool_errors ? ` (${t.tool_errors} failed)` : '') +
				` · ${tokens_text(t.input_tokens, t.output_tokens)}` +
				(t.cost_usd ? ` · ${money(t.cost_usd)}` : '') +
				` · ${seconds(t.duration_ms)}` +
				(masked
					? ` · ${masked} ${masked === 1 ? 'secret' : 'secrets'} masked`
					: '') +
				(side ? `\n  Side requests · ${side_usage_text(side)}` : '') +
				(agents
					? agents
							.map((a) => `\n  Agent · ${agent_usage_text(a)}`)
							.join('')
					: '') +
				(top ? `\n  Top tools · ${top}` : '')
			);
		})
		.join('\n');
}
