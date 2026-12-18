import { randomUUID } from 'node:crypto';
import type {
	ExtensionAgentHost,
	ExtensionContext,
	HarnessApi,
} from 'svarness';
import { ask_merge } from './branch-review.ts';
import { delegation_feed } from './delegation-feed.ts';
import { PeerInbox } from './peer-inbox.ts';
import { Team } from './team.ts';
import { bindings, tool_names } from './tools.ts';

export function agent_argument(args: string) {
	const name = args.trim();

	if (/\s/.test(name)) throw new Error('Usage: /agents [name]');

	return name || undefined;
}

export default function register(
	api: Pick<
		HarnessApi,
		| 'register_agents'
		| 'register_command'
		| 'on_dispose'
		| 'on'
		| 'events'
	> & {
		helpers: Pick<HarnessApi['helpers'], 'redact'>;
		ui(signal: AbortSignal): Pick<ExtensionContext['ui'], 'select'>;
	},
) {
	const roots = new Map<ExtensionAgentHost, Team>();
	let inbox: PeerInbox | undefined;
	const lifetime = new AbortController();
	let session: AbortSignal | undefined;

	api.on('session_start', ({ signal }) => {
		session = signal;
	});

	function current() {
		for (const [host, team] of roots)
			if (host.current?.()) return team;
	}

	api.on_dispose(() => {
		lifetime.abort();
		roots.clear();
	});

	api.register_command({
		name: 'agent-tree',
		description: 'Follow this team’s agents, workers and their tasks',
		async run(_args, ctx) {
			const signal = AbortSignal.any([ctx.signal, lifetime.signal]);
			await ctx.ui.panel(
				delegation_feed(current, api.helpers.redact, signal),
				signal,
			);
		},
	});

	api.register_command({
		name: 'agents',
		description: 'Browse agents, or open one by name',
		run(args, ctx) {
			const name = agent_argument(args);
			ctx.after_command(() => ctx.ui.open_agents(name));
		},
	});
	api.register_agents((support) => ({
		tool_names,
		bindings,
		create(host) {
			const team = new Team(host, support, async (branch, closed) => {
				const signal = AbortSignal.any([
					closed,
					lifetime.signal,
					...(session ? [session] : []),
				]);
				if (signal.aborted || host.current?.() === false)
					return false;

				const merge = await ask_merge(api.ui(signal), branch);
				return merge && !signal.aborted;
			});
			roots.set(host, team);
			team.on_dispose = () => roots.delete(host);
			team.activity = (ref) => {
				const active = session;
				const run = randomUUID();
				let started = false;

				return (state) => {
					if (
						!active ||
						active.aborted ||
						lifetime.signal.aborted ||
						!host.current?.()
					)
						return;
					if (state === 'started') started = true;
					if (started)
						api.events.emit('agents:activity', { ref, run, state });
				};
			};
			team.delegate = (agent, to) => {
				if (!inbox || !host.current?.())
					throw new Error('No active session for peer messaging.');

				return inbox.delegate(agent, to);
			};

			return team;
		},
		peers(host) {
			inbox = new PeerInbox(host, support);
			return inbox;
		},
	}));
}
