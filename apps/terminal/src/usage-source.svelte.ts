import type { Conversation, WidgetSource } from '@svarness/core';
import { untrack } from 'svelte';
import {
	money,
	scope_label,
	seconds,
	tokens_text,
	usage_unavailable,
} from '@svarness/view';
import type { AppServices } from './services.ts';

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
					// oxlint-disable-next-line no-meaningless-void-operator -- reads the messages so the effect reruns when one is added
					void chat.messages.length;
					untrack(() => {
						try {
							const { totals: t } = services.usage(scope);
							emit({
								status: 'ok',
								text:
									`${scope_label(scope)}: ` +
									`${t.turns} turns, ${t.requests} requests, ${t.tools} tool calls, ` +
									`${tokens_text(t.input_tokens, t.output_tokens)}` +
									(t.cost_usd ? `, ${money(t.cost_usd)}` : '') +
									`, ${seconds(t.duration_ms)}`,
								data: { scope, totals: t },
							});
						} catch {
							emit({
								status: 'error',
								text: usage_unavailable,
							});
						}
					});
				});
			});

			signal.addEventListener('abort', stop, { once: true });
		},
	};
}
