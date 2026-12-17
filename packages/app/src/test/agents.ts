import type {
	ExtensionAgentProvider,
	ExtensionApi,
} from '@svarness/domain/extension-api';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'vite-plus/test';
import { agent_support, create_team } from '../agent/host.svelte.ts';
import type { TeamOptions } from '../agent/ports.ts';
import {
	QueuedMail,
	type MailPort,
} from '../agent/queued-mail.svelte.ts';
import { shipped_packages } from '../extensions/package-store.ts';

const pkg = shipped_packages(
	join(import.meta.dirname, '../../../../extensions'),
).find(({ id }) => id === 'agents');

export const agent_test = test.runIf(!!pkg);
export let agent_provider: ExtensionAgentProvider;

if (pkg) {
	const entry = pathToFileURL(join(pkg.root, pkg.source));

	const setup: (
		api: Pick<ExtensionApi, 'register_agents' | 'register_command'>,
	) => void = (await import(entry.href)).default;

	setup({
		register_command() {},
		register_agents(create) {
			agent_provider = create(agent_support());
		},
	});
}

export function test_team(options: TeamOptions) {
	return create_team(agent_provider, options);
}

export function test_peers(id: () => string, chat: MailPort) {
	return agent_provider.peers(id, new QueuedMail(chat));
}
