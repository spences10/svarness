<!-- npm, pnpm or bun: which one the install commands are written for. -->
<script lang="ts">
	import { landing_copy, launchers } from '#lib/messaging.ts';
	import {
		choose_package_manager,
		package_manager,
	} from '#lib/package-manager.svelte.ts';
	import SelectionPill from './selection-pill.svelte';

	const selected = $derived(
		launchers.findIndex(({ id }) => id === package_manager.current),
	);
</script>

<fieldset
	class="inline-grid auto-cols-fr gap-(--gap) rounded-lg border border-input/55 p-0.75 font-mono text-[0.8125rem] [--gap:0.25rem] [--pill:calc(var(--radius)-0.1875rem)]"
>
	<legend class="sr-only">{landing_copy.manager_label}</legend>
	<SelectionPill
		{selected}
		class="rounded-(--pill) bg-card inset-ring-primary"
	/>
	{#each launchers as manager, index (manager.id)}
		<label
			class="group relative row-start-1 cursor-pointer text-center"
			style:grid-column={index + 1}
		>
			<input
				class="peer absolute inset-0 size-full cursor-pointer opacity-0"
				type="radio"
				name="package-manager"
				value={manager.id}
				checked={package_manager.current === manager.id}
				onchange={() => choose_package_manager(manager.id)}
			/>
			<span
				class="block rounded-(--pill) px-[clamp(0.3125rem,1.5vw,0.625rem)] py-1.5 text-muted-foreground transition-colors group-hover:text-foreground peer-checked:text-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foreground"
				>{manager.id}</span
			>
		</label>
	{/each}
</fieldset>
