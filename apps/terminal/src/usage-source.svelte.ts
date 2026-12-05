import type { Conversation, WidgetSource } from '@sth/core';
import { untrack } from 'svelte';
import { compact, money } from './commands';
import type { AppServices } from './services';

// Live telemetry totals. The app supplies it because the app owns telemetry:
// it re-emits each time a turn finishes.
export function create_usage_source(
	chat: Conversation,
	services: Pick<AppServices, 'usage'>,
): WidgetSource {
	return {
		name: 'usage',
		description:
			'Token, request, tool-call and cost totals, refreshed after each turn.',
		args: {
			scope: {
				type: 'string',
				description: '"session" (default) or "workspace".',
			},
		},
		start({ scope = 'session' }, emit, signal) {
			if (scope !== 'session' && scope !== 'workspace')
				return emit({
					status: 'error',
					text: 'scope must be session or workspace.',
				});
			const stop = $effect.root(() => {
				$effect(() => {
					// Re-run when a turn starts or finishes.
					if (chat.phase !== 'idle') return;
					void chat.messages.length;
					untrack(() => {
						try {
							const { totals: t } = services.usage(scope);
							emit({
								status: 'ok',
								text:
									`${scope === 'session' ? 'This session' : 'This workspace'}: ` +
									`${t.turns} turns, ${t.requests} requests, ${t.tools} tool calls, ` +
									`${compact(t.input_tokens)} in / ${compact(t.output_tokens)} out` +
									(t.cost_usd ? `, ${money(t.cost_usd)}` : '') +
									`, ${(t.duration_ms / 1000).toFixed(1)}s`,
								data: { scope, totals: t },
							});
						} catch {
							emit({
								status: 'error',
								text: 'Usage is not available.',
							});
						}
					});
				});
			});
			signal.addEventListener('abort', stop, { once: true });
		},
	};
}
