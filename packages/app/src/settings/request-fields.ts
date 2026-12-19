import type { Field } from './settings.svelte.ts';

export type RequestChoice =
	| 'codex_speed'
	| 'request_timeout'
	| 'request_retries'
	| 'max_reply';

export type RequestText = 'http_proxy';

export const request_fields: readonly Field[] = [
	{
		key: 'codex_speed',
		label: 'Codex speed',
		hint: 'Fast requests priority processing for all OpenAI Codex requests. It uses more of your allowance. Availability depends on your plan and model.',
		kind: 'choice',
		options: [
			{ value: 'standard', label: 'Standard' },
			{ value: 'fast', label: 'Fast' },
		],
	},
	{
		key: 'request_timeout',
		label: 'Request timeout',
		hint: "How long to wait for the provider to answer a model request before it fails. Pi default: the provider client's own (10 minutes for OpenAI and Anthropic). A slow reasoning model may need a long wait.",
		kind: 'choice',
		options: [
			{ value: 'pi', label: 'Pi default' },
			...[
				['60000', '1 minute'],
				['120000', '2 minutes'],
				['300000', '5 minutes'],
				['600000', '10 minutes'],
				['1800000', '30 minutes'],
			].map(([value, label]) => ({ value, label })),
		],
	},
	{
		key: 'request_retries',
		label: 'Request retries',
		hint: "How many times the provider client retries a model request that fails on a network error, rate limit or server error, with backoff. Pi default: the client's own (2 for OpenAI and Anthropic). Applies to every model request, side requests included.",
		kind: 'choice',
		options: [
			{ value: 'pi', label: 'Pi default' },
			{ value: '0', label: 'None' },
			...['1', '4', '8'].map((n) => ({ value: n, label: n })),
		],
	},
	{
		key: 'max_reply',
		label: 'Max reply length',
		hint: "Most tokens the model may write in one reply, thinking included; never above the model's own limit. A reply cut off at the limit ends there. Pi default: the model's limit.",
		kind: 'choice',
		options: [
			{ value: 'pi', label: "Pi default (model's limit)" },
			...['4096', '8192', '16384', '32768'].map((n) => ({
				value: n,
				label: `${Number(n) / 1024}k tokens`,
			})),
		],
	},
	{
		key: 'http_proxy',
		label: 'HTTP proxy',
		hint: 'http:// or https:// URL that model requests go through. Blank uses the HTTP_PROXY and HTTPS_PROXY environment variables. The URL is saved as typed, so a password in it is saved with your settings.',
		kind: 'text',
		placeholder: 'none',
	},
];
