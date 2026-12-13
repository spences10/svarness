import {
	Conversation,
	type ChatModel,
	type ConversationOptions,
} from '@svarness/core';
import { memory_writer } from '@svarness/core/testing';
import { onTestFinished } from 'vite-plus/test';
import { start_web, type WebOptions } from '../server.svelte.ts';
import { TestSettings } from '../test-settings.svelte.ts';
import type { Action, UsageSummary } from '../wire/index.ts';

const test_usage: UsageSummary = {
	totals: {
		turns: 2,
		requests: 3,
		tools: 4,
		tool_errors: 1,
		input_tokens: 1200,
		output_tokens: 300,
		cache_read_tokens: 0,
		cost_usd: 0.02,
		duration_ms: 4500,
	},
	tools: [{ name: 'read', calls: 3, errors: 0, avg_ms: 12 }],
};

// Real loopback server and cookie. Use fetch directly for anonymous requests.
export async function open_test_web(
	model: ChatModel = { async reply() {} },
	options: Pick<ConversationOptions, 'views' | 'sources' | 'shell'> &
		Pick<WebOptions, 'build_view' | 'commands' | 'extensions'> = {},
) {
	const { files, writer } = memory_writer();
	const { views, sources, shell, ...routes } = options;

	const conversation = new Conversation({
		model,
		writer,
		views,
		sources,
		shell,
	});

	onTestFinished(() => conversation.dispose());
	const settings = new TestSettings();

	const web = await start_web({
		conversation,
		settings,
		...routes,
		services: {
			usage: () => test_usage,
			list_files: async (dir) => ({
				entries: [dir + '/hello.ts'],
				omitted: false,
			}),
			read_file: async (path) => {
				if (path.includes('secret'))
					throw new Error('Denied: ' + path);

				return 'text of ' + path;
			},
		},
	});

	onTestFinished(() => web.stop());
	const { origin, host, searchParams: params } = new URL(web.url);
	const token = params.get('token')!;
	const cookie = `svarness_web=${token}`;

	const post_raw = (
		body: string,
		headers: Record<string, string> = {},
	) =>
		fetch(origin + '/action', {
			method: 'POST',
			headers: {
				cookie,
				'content-type': 'application/json',
				...headers,
			},
			body,
		});

	return {
		web,
		conversation,
		settings,
		files,
		usage: test_usage,
		token,
		origin,
		host,
		cookie,
		get: (path: string) =>
			fetch(origin + path, { headers: { cookie } }),
		post_raw,
		post: (body: Action, headers?: Record<string, string>) =>
			post_raw(JSON.stringify(body), headers),
	};
}
