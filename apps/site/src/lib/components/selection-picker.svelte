<script lang="ts" generics="T extends string">
	import SelectionPill from './landing/selection-pill.svelte';

	let {
		name,
		legend,
		options,
		value,
		choose,
	}: {
		name: string;
		legend: string;
		options: readonly { id: T; label?: string }[];
		value: T;
		choose: (id: T) => void;
	} = $props();

	const selected = $derived(
		options.findIndex(({ id }) => id === value),
	);
</script>

<fieldset
	class="inline-grid auto-cols-fr gap-(--gap) rounded-lg border border-input/55 p-0.75 font-mono text-[0.8125rem] [--gap:0.25rem] [--pill:calc(var(--radius)-0.1875rem)]"
>
	<legend class="sr-only">{legend}</legend>
	<SelectionPill
		{selected}
		class="rounded-(--pill) bg-card inset-ring-primary"
	/>
	{#each options as option, index (option.id)}
		<label
			class="group relative row-start-1 cursor-pointer text-center"
			style:grid-column={index + 1}
		>
			<input
				class="peer absolute inset-0 size-full cursor-pointer opacity-0"
				type="radio"
				{name}
				value={option.id}
				checked={value === option.id}
				onchange={() => choose(option.id)}
			/>
			<span
				class="block rounded-(--pill) px-[clamp(0.3125rem,1.5vw,0.625rem)] py-1.5 text-muted-foreground transition-colors group-hover:text-foreground peer-checked:text-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-foreground"
			>
				{option.label ?? option.id}
			</span>
		</label>
	{/each}
</fieldset>
