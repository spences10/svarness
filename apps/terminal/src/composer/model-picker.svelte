<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import { model_options } from '@svarness/app/models/choices';
	import type { ModelServices } from '@svarness/app/services';
	import { string_width } from '@svarness/app/string-width';
	import { error_text } from '@svarness/core';
	import {
		clip_text,
		matching_options,
		type Theme,
	} from '@svarness/presentation';
	import { onMount } from 'svelte';
	import { use_dimensions } from '../dimensions.ts';
	import CommandPicker from './command-picker.svelte';

	let {
		models,
		query,
		current,
		theme,
		onchoose,
		oncomplete,
		onclose,
	}: {
		models: ModelServices;
		query: string;
		current: { provider: string; model: string };
		theme: Theme;
		onchoose: (option: Choice) => void;
		oncomplete: (option: Choice) => void;
		onclose: () => void;
	} = $props();

	const dimensions = use_dimensions();
	let catalog = $state.raw<Choice[]>([]);
	let empty = $state('Loading models…');

	onMount(async () => {
		try {
			catalog = await model_options(models);
			empty = catalog.length
				? 'No matching models'
				: 'Use /login to add a provider';
		} catch (error) {
			empty = error_text(error);
		}
	});

	const matches = $derived.by(() => {
		let rows = catalog;

		for (const word of query.trim().split(/\s+/))
			rows = matching_options(rows, word);

		return rows;
	});

	const selected_id = $derived(
		matches.find((row) => row.id === query.trim())?.id ??
			`${current.provider}/${current.model}`,
	);

	// Reserve the frame, row cursor and a space before the provider.
	const columns = $derived.by(() => {
		let provider = 0;
		let model = 0;

		for (const { group, hint, label } of matches) {
			provider = Math.max(provider, string_width(group ?? ''));
			model = Math.max(model, string_width(hint ?? label));
		}

		return Math.max(
			0,
			Math.min(model, dimensions.width - 11 - provider - 2),
		);
	});

	const options = $derived(
		matches.map(({ group, hint, label, ...row }) => {
			const text = clip_text(hint ?? label, columns, string_width);

			const padding =
				columns - string_width(text) + (row.marker ? 0 : 2);

			return {
				...row,
				label: text + ' '.repeat(padding),
				hint: group,
			};
		}),
	);
</script>

<CommandPicker
	title={`Models · ${options.length}`}
	{options}
	{selected_id}
	query=""
	{theme}
	{empty}
	{onchoose}
	{oncomplete}
	{onclose}
/>
