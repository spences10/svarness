<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import type { SiteTheme } from '#lib/themes.ts';

	let {
		themes,
		chosen,
		pick,
	}: {
		themes: readonly SiteTheme[];
		chosen: string;
		pick: (slug: string) => void;
	} = $props();
</script>

<fieldset class="flex gap-0.5" title={chrome_copy.theme.hint}>
	<legend class="sr-only">{chrome_copy.theme.label}</legend>
	{#each themes as theme (theme.slug)}
		<label
			class="relative grid h-10 w-[clamp(1.625rem,3.5vw,2rem)] cursor-pointer place-items-center"
			title={theme.name}
		>
			<input
				class="peer absolute inset-0 size-full cursor-pointer opacity-0"
				type="radio"
				name="theme"
				value={theme.slug}
				checked={chosen === theme.slug}
				onchange={() => pick(theme.slug)}
			/>
			<span
				class="size-4.5 rounded-[3px] border border-input outline-offset-2 peer-checked:outline-2 peer-checked:outline-primary peer-focus-visible:outline-2 peer-focus-visible:outline-foreground"
				style:background="linear-gradient(135deg, {theme.background} 50%,
				{theme.accent} 50%)"
			></span>
			<span class="sr-only">{theme.name}</span>
		</label>
	{/each}
</fieldset>
