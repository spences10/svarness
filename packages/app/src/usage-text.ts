import {
	agent_usage_text,
	scope_label,
	side_usage_text,
	usage_scopes,
	usage_totals_text,
	type NoticePart,
} from '@svarness/view';
import type { AppServices } from './services.ts';

// The /usage message: this session and this workspace.
export function usage_notice(services: Pick<AppServices, 'usage'>) {
	return usage_scopes.flatMap((scope) => {
		const { totals, tools, side, agents } = services.usage(scope);

		const lines: NoticePart[][] = [
			[
				{ text: scope_label(scope), role: 'heading' },
				{ text: ` · ${usage_totals_text(totals)}` },
			],
		];

		if (side)
			lines.push([
				{ text: `  Side requests · ${side_usage_text(side)}` },
			]);

		for (const agent of agents ?? [])
			lines.push([{ text: `  Agent · ${agent_usage_text(agent)}` }]);

		if (tools.length)
			lines.push([
				{ text: '  Top tools · ' },
				...tools.map(
					({ name, calls, errors, avg_ms }, i): NoticePart => ({
						text: `${i ? ', ' : ''}${name} x${calls}${errors ? ` (${errors} failed)` : ''} ${avg_ms}ms`,
						role: errors ? 'failure' : undefined,
					}),
				),
			]);

		return lines;
	});
}
