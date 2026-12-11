import type { Choice } from './commands/commands.ts';
import type { ModelServices } from './services.ts';
import type { Settings } from './settings/settings.svelte.ts';

// Marks a model that can reason; the picker explains it once in its footer.
export const thinking_marker = '◆';

// The last path segment of a model id: `a/b/deepseek-v4` -> `deepseek-v4`.
function short_id(id: string): string {
	return id.slice(id.lastIndexOf('/') + 1);
}

// Model choices grouped by provider: one provider's models, or those of
// every provider with credentials. The row shows the display name; a muted
// id appears only where two names would otherwise look the same. The
// choice id stays `provider/model`; filtering also matches the id and the
// provider.
export async function model_options(
	models: ModelServices,
	provider?: string,
): Promise<Choice[]> {
	const providers = provider
		? [provider]
		: (await models.configured()).map((c) => c.provider);

	const rows = providers.flatMap((p) =>
		models
			.models(p)
			.map((m) => ({ p, m, group: models.provider_name(p) })),
	);

	const seen = new Map<string, number>();

	for (const { m } of rows) {
		const key = m.name.toLowerCase();
		seen.set(key, (seen.get(key) ?? 0) + 1);
	}

	return rows.map(({ p, m, group }) => ({
		id: `${p}/${m.id}`,
		label: m.name,
		description: '',
		group,
		hint:
			(seen.get(m.name.toLowerCase()) ?? 0) > 1
				? short_id(m.id)
				: undefined,
		marker: m.thinking.length ? thinking_marker : undefined,
		legend: `${thinking_marker} thinking`,
		search: `${p}/${m.id} ${group}`,
	}));
}

// The header label for the chosen model: its display name, or the raw
// `provider/model` when the catalogue does not know it.
export function model_label(
	models: ModelServices,
	provider: string,
	model: string,
): string {
	return (
		models.model(provider, model)?.name ?? `${provider}/${model}`
	);
}

// The header: the chosen model, or `run` (Live, Offline demo) before one
// is chosen.
export function header_label(
	models: ModelServices | undefined,
	settings: Settings,
	run: string,
): string {
	const { provider, model } =
		settings.model_override ?? settings.session_model.value;

	return models && model ? model_label(models, provider, model) : run;
}

// Providers for /settings, ready ones first: `OpenAI · OpenAI API key · ready`.
export async function provider_options(
	models: ModelServices,
): Promise<Choice[]> {
	const ready = new Map(
		(await models.configured()).map((c) => [c.provider, c]),
	);

	const option = (
		p: ReturnType<ModelServices['providers']>[number],
	) => {
		const found = ready.get(p.id);

		return {
			id: p.id,
			label: p.name,
			description: [
				p.methods.map((m) => m.label).join(' or ') ||
					'environment only',
				found &&
					(found.source === 'stored'
						? 'ready · stored'
						: `ready · ${found.source}`),
			]
				.filter(Boolean)
				.join(' · '),
		};
	};

	const all = models.providers();

	return [
		...all.filter((p) => ready.has(p.id)),
		...all.filter((p) => !ready.has(p.id)),
	].map(option);
}

// Sets provider and model from a `provider/model` choice id.
export function choose_model(settings: Settings, id: string) {
	const at = id.indexOf('/');
	settings.session_model.select({
		provider: id.slice(0, at),
		model: id.slice(at + 1),
	});

	return `Model · ${id}`;
}
