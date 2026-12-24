import type {
	CompactionSettings,
	ContextStore,
	QueueMode,
	QueueModes,
} from '@svarness/domain';
import type { Caching, RequestSettings } from '@svarness/model';
import type { Settings } from './settings.svelte.ts';

export function compaction_settings(
	choice: string,
	keep = 'pi',
): CompactionSettings {
	if (choice === 'off') return { enabled: false };

	return {
		enabled: true,
		...(choice !== 'pi' && { reserve_tokens: Number(choice) }),
		...(keep !== 'pi' && { keep_recent_tokens: Number(keep) }),
	};
}

export function caching_of(
	choice: string,
	session: string | undefined,
): Caching {
	const retention =
		choice === 'none' || choice === 'long' ? choice : 'short';

	return { session, retention };
}

export const gated_context =
	(
		settings: Pick<Settings, 'context_sidecar'>,
		source: () => ContextStore | undefined,
	) =>
	() =>
		settings.context_sidecar === 'on' ? source() : undefined;

const optional_number = (choice: string) =>
	choice === 'pi' ? undefined : Number(choice);

export const request_settings = (choices: {
	fast_for: RequestSettings['fast_for'];
	request_timeout: string;
	request_retries: string;
	max_reply: string;
	http_proxy: string;
}): RequestSettings => ({
	fast_for: choices.fast_for,
	timeout_ms: optional_number(choices.request_timeout),
	max_retries: optional_number(choices.request_retries),
	max_tokens: optional_number(choices.max_reply),
	proxy: choices.http_proxy.trim() || undefined,
});

export function parse_proxy(value: string): void {
	if (!value.trim()) return;
	const url = URL.parse(value.trim());

	if (url?.protocol !== 'http:' && url?.protocol !== 'https:')
		throw new Error(
			'Proxy must be an http:// or https:// URL, e.g. http://localhost:3128.',
		);
}

const delivery = (mode: string): QueueMode =>
	mode === 'all' ? 'all' : 'one-at-a-time';

export const queue_modes = (choices: {
	steering_mode: string;
	follow_up_mode: string;
}): QueueModes => ({
	steering: delivery(choices.steering_mode),
	follow_up: delivery(choices.follow_up_mode),
});

export const turn_options_of = (settings: Settings) => ({
	compaction: () =>
		compaction_settings(
			settings.compaction,
			settings.compaction_keep,
		),
	queue_modes: () => queue_modes(settings),
});
