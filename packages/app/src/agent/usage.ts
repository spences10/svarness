import type { AppServices } from '../services.ts';
import type { SessionStores } from '../session/services.svelte.ts';

export function usage_services(
	{
		history,
		telemetry,
	}: Pick<SessionStores, 'history' | 'telemetry'>,
	workspace: string,
	current: () => string,
	flush: () => void,
): Pick<AppServices, 'usage' | 'usage_models'> {
	function sessions() {
		const id = current();
		const agents = history.agents(workspace, id);

		return { agents, ids: [id, ...agents.map((agent) => agent.id)] };
	}

	return {
		usage(scope) {
			flush();

			if (scope === 'workspace') return telemetry.usage(workspace);

			const { agents, ids } = sessions();
			const summary = telemetry.usage(workspace, ids);

			if (agents.length)
				summary.agents = agents.map(({ id, name }) => {
					const { tool_errors: _, ...totals } = telemetry.totals(
						workspace,
						id,
					);

					return { name, ...totals };
				});

			return summary;
		},
		usage_models: () => telemetry.by_model(workspace, sessions().ids),
	};
}
