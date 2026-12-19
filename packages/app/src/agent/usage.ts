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
): Pick<AppServices, 'usage'> {
	return {
		usage(scope, detail) {
			flush();

			if (scope === 'workspace') return telemetry.usage(workspace);

			const id = current();
			const agents = history.agents(workspace, id);
			const ids = [id, ...agents.map((agent) => agent.id)];
			const summary = telemetry.usage(workspace, ids);

			if (agents.length)
				summary.agents = agents.map(({ id, name }) => {
					const { tool_errors: _, ...totals } = telemetry.totals(
						workspace,
						id,
					);

					return { name, ...totals };
				});

			return detail === 'by_model'
				? { ...summary, models: telemetry.by_model(workspace, ids) }
				: summary;
		},
	};
}
