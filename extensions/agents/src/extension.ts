import type { ExtensionApi } from 'svarness';
import { Team } from './team.ts';
import { team_tool_names } from './tools.ts';
import { PeerInbox } from './peer-inbox.ts';

export function agent_argument(args: string) {
	const name = args.trim();

	if (/\s/.test(name)) throw new Error('Usage: /agents [name]');

	return name || undefined;
}

export default function register(
	api: Pick<ExtensionApi, 'register_agents' | 'register_command'>,
) {
	api.register_command({
		name: 'agents',
		description: 'Browse agents, or open one by name',
		run(args, ctx) {
			const name = agent_argument(args);
			ctx.after_command(() => ctx.ui.open_agents(name));
		},
	});
	api.register_agents((support) => ({
		tool_names: [
			...Object.values(support.peer_names),
			...Object.values(team_tool_names),
		],
		create: (host) => new Team(host, support),
		peers: (host) => new PeerInbox(host, support),
	}));
}
