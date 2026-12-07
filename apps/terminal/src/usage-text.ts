import {
	money,
	seconds,
	side_usage_text,
	tokens_text,
} from '@svarness/view';
import type { AppServices } from './services';

// The /usage message: this session and this workspace.
export function usage_text(services: AppServices) {
	return (['session', 'workspace'] as const)
		.map((scope) => {
			const {
				totals: t,
				tools,
				masked,
				side,
			} = services.usage(scope);

			const top = tools
				.map(
					(x) =>
						`${x.name} x${x.calls}${x.errors ? ` (${x.errors} failed)` : ''} ${x.avg_ms}ms`,
				)
				.join(', ');

			return (
				`${scope === 'session' ? 'This session' : 'This workspace'} · ` +
				`${t.turns} turns · ${t.requests} requests · ${t.tools} tool calls` +
				(t.tool_errors ? ` (${t.tool_errors} failed)` : '') +
				` · ${tokens_text(t.input_tokens, t.output_tokens)}` +
				(t.cost_usd ? ` · ${money(t.cost_usd)}` : '') +
				` · ${seconds(t.duration_ms)}` +
				(masked
					? ` · ${masked} ${masked === 1 ? 'secret' : 'secrets'} masked`
					: '') +
				(side ? `\n  Side requests · ${side_usage_text(side)}` : '') +
				(top ? `\n  Top tools · ${top}` : '')
			);
		})
		.join('\n');
}
