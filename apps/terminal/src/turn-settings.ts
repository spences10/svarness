// What a saved setting choice means for a turn.
import type {
	Caching,
	RequestSettings,
	Selection,
} from '@svarness/model';
import {
	unlimited_rounds,
	type CompactionSettings,
	type ContextStore,
} from '@svarness/core';
import type { Settings } from './settings.svelte';

// When to compact by itself and how much recent text stays; Pi's default
// fills in what a choice leaves out.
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

// The tool rounds a saved choice stands for; Off is unlimited.
export function round_count(choice: string): number {
	if (choice === 'off') return unlimited_rounds;

	return Number(choice) || 100;
}

// The Shell review choice as a review rule; Follow edit mode is none.
export const shell_rule = (choice: string) =>
	choice === 'always' || choice === 'destructive'
		? choice
		: undefined;

// How the provider caches a request: under the session's id, for the length
// a saved choice stands for; unknown is Pi's default, 5 minutes.
export function caching_of(
	choice: string,
	session: string | undefined,
): Caching {
	const retention =
		choice === 'none' || choice === 'long' ? choice : 'short';

	return { session, retention };
}

// The sidecar for the model, or nothing while the setting is off.
export const gated_context =
	(
		settings: Pick<Settings, 'context_sidecar'>,
		source: () => ContextStore | undefined,
	) =>
	() =>
		settings.context_sidecar === 'on' ? source() : undefined;

// The provider, model and thinking level the settings choose.
export const selection_of = (
	settings: Pick<Settings, 'provider' | 'model' | 'thinking'>,
): Selection => ({
	provider: settings.provider,
	model: settings.model,
	thinking: settings.thinking,
});

// A number of Request timeout, Request retries or Max reply length; the
// choice "pi" leaves it to the provider's own default.
const optional_number = (choice: string) =>
	choice === 'pi' ? undefined : Number(choice);

// How model requests are made, from the saved choices.
export const request_settings = (choices: {
	request_timeout: string;
	request_retries: string;
	max_reply: string;
	http_proxy: string;
}): RequestSettings => ({
	timeout_ms: optional_number(choices.request_timeout),
	max_retries: optional_number(choices.request_retries),
	max_tokens: optional_number(choices.max_reply),
	proxy: choices.http_proxy.trim() || undefined,
});

// Throws for a proxy Bun cannot use; blank means none.
export function parse_proxy(value: string): void {
	if (!value.trim()) return;
	const url = URL.parse(value.trim());

	if (url?.protocol !== 'http:' && url?.protocol !== 'https:')
		throw new Error(
			'Proxy must be an http:// or https:// URL, e.g. http://localhost:3128.',
		);
}
