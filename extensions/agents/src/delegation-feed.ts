import type { ExtensionFeed, ExtensionFeedRow } from 'svarness';
import type { Team } from './team.ts';

function rows(team: Team, redact: (text: string) => string) {
	const result: ExtensionFeedRow[] = [];

	function visit(current: Team, parents: string[]) {
		for (const agent of current.agents) {
			const { name, status, task, call } = agent;
			const path = [...parents, name];
			const label = `${status} │ ${path.join(' › ')}`;

			result.push({
				// Names are unique within a team, not across sibling teams.
				id: JSON.stringify(path),
				label,
				detail: [
					label,
					call
						? 'Spawn call: ' + redact(call)
						: 'Spawn call unavailable',
					'Task: ' + redact(task),
				].join('\n'),
			});

			const workers = current.workers(name);

			if (workers) visit(workers, path);
		}
	}

	visit(team, []);

	return result;
}

export function delegation_feed(
	current: () => Team | undefined,
	redact: (text: string) => string,
	signal: AbortSignal,
): ExtensionFeed {
	return {
		kind: 'feed',
		title: 'Agent tree · live session',
		empty: 'No agents started in this team.',
		subscribe(publish) {
			let team = current();
			let previous: string | undefined;

			function stop() {
				clearInterval(timer);
				signal.removeEventListener('abort', close);
			}

			function close() {
				stop();
				publish();
			}

			function refresh() {
				const active = current();

				if (signal.aborted || (team && team !== active))
					return close();
				team = active;
				const next = team ? rows(team, redact) : [];

				const snapshot = JSON.stringify(next);

				if (snapshot === previous) return;
				previous = snapshot;
				publish(next);
			}

			// The public host exposes current status, not a status subscription.
			const timer = setInterval(refresh, 500);
			timer.unref();
			signal.addEventListener('abort', close, { once: true });
			refresh();

			return stop;
		},
	};
}
