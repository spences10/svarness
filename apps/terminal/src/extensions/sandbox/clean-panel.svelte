<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import type { SandboxSetup } from '@svarness/app/extensions/sandbox/setup';
	import type { LeftOver, LeftSandbox } from '@svarness/sandbox';
	import type { Theme } from '@svarness/presentation';
	import { onMount, untrack } from 'svelte';
	import CommandPicker from '../../composer/command-picker.svelte';

	let {
		setup,
		found,
		theme,
		onclose,
	}: {
		setup: SandboxSetup;
		// What startup already listed. Absent: the panel lists them.
		found?: LeftOver;
		theme: Theme;
		onclose: (message?: string, error?: boolean) => void;
	} = $props();

	let left = $state.raw<LeftSandbox[] | undefined>(
		untrack(() => found?.sandboxes),
	);

	let deleted = $state(0);
	let branches = $state.raw<string[]>([]);
	let busy = $state(false);

	const failed_text = (f: LeftOver['failed']) =>
		f.map((x) => `${x.label}: ${x.error}`).join(' · ');

	onMount(() => {
		if (left) return;

		setup.left_over().then(
			(result) => {
				const failed = failed_text(result.failed);

				if (!result.sandboxes.length)
					return onclose(
						failed || 'No sandboxes left from this workspace.',
						!!failed,
					);
				left = result.sandboxes;
			},
			(error) => onclose(String(error), true),
		);
	});

	const deleted_text = () =>
		deleted
			? `Deleted ${deleted} sandbox${deleted === 1 ? '' : 'es'}${branches.length ? `; changes on ${branches.join(', ')}` : ''}.`
			: undefined;

	const done = () => onclose(deleted_text());

	async function remove(chosen: readonly LeftSandbox[]) {
		if (busy) return;
		busy = true;

		try {
			const removed = await setup.remove(chosen);
			deleted += removed.deleted;
			branches = [...branches, ...removed.branches];

			if (removed.kept.length)
				return onclose(
					[
						deleted_text(),
						...removed.kept.map(
							(k) => `Kept ${k.sandbox.name}: ${k.error}`,
						),
					]
						.filter(Boolean)
						.join(' · '),
					true,
				);
			left = left?.filter((s) => !chosen.includes(s));
			busy = false;

			if (!left?.length) done();
		} catch (error) {
			onclose(
				`Deleting failed · ${error instanceof Error ? error.message : String(error)}`,
				true,
			);
		}
	}

	let options = $derived<Choice[]>(
		left
			? [
					{
						id: '*',
						label: `Bring back and delete all ${left.length}`,
						description:
							'Changes come back as branches agents/<name> first; a sandbox whose changes cannot come back is kept. Image probe sandboxes hold no work and are just deleted. Another svarness window here may use them',
					},
					...left.map((s) => ({
						id: `${s.provider}/${s.name}`,
						label: s.probe
							? 'Delete an image probe’s sandbox'
							: `Bring back and delete ${s.agent}`,
						description: `${s.label} · ${s.name}`,
					})),
				]
			: [],
	);

	function choose(option: Choice) {
		if (!left) return;

		void remove(
			option.id === '*'
				? left
				: left.filter((s) => `${s.provider}/${s.name}` === option.id),
		);
	}
</script>

<CommandPicker
	title={busy
		? 'Sandboxes · bringing changes back…'
		: `Sandboxes svarness left in this ${found ? 'session' : 'workspace'} · Esc keeps them`}
	{options}
	empty={left ? 'No matches' : 'Looking…'}
	{theme}
	onchoose={choose}
	onclose={done}
/>
