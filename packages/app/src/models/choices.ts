import { split_model_id } from '@svarness/model';
import type { Choice } from '../commands/commands.ts';
import type { ModelServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';

export const thinking_marker = '◆';

function short_id(id: string): string {
	return id.slice(id.lastIndexOf('/') + 1);
}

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

export function model_label(
	models: ModelServices,
	provider: string,
	model: string,
): string {
	return (
		models.model(provider, model)?.name ?? `${provider}/${model}`
	);
}

export function header_label(
	models: ModelServices | undefined,
	settings: Settings,
	run: string,
): string {
	const { provider, model } =
		settings.model_override ?? settings.session_model.value;

	return models && model ? model_label(models, provider, model) : run;
}

export async function classifier_options(
	models: ModelServices,
): Promise<Choice[]> {
	const configured = await models.configured('classifier');

	const choices = configured.flatMap(({ provider }) =>
		models.classifiers(provider).map(({ id, name }) => {
			const key = `${provider}/${id}`;

			return { id: key, label: name, description: key, search: key };
		}),
	);

	return [
		{
			id: '',
			label: 'Off',
			description: choices.length
				? ''
				: 'Use /login to add a classifier provider',
		},
		...choices,
	];
}

export async function provider_options(
	models: ModelServices,
	catalog: 'chat' | 'all' = 'chat',
): Promise<Choice[]> {
	const ready = new Map(
		(await models.configured(catalog)).map((c) => [c.provider, c]),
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

	const all = models.providers(catalog);

	return [
		...all.filter((p) => ready.has(p.id)),
		...all.filter((p) => !ready.has(p.id)),
	].map(option);
}

export function choose_model(settings: Settings, id: string) {
	settings.session_model.select(split_model_id(id) ?? { model: id });

	return `Model · ${id}`;
}
