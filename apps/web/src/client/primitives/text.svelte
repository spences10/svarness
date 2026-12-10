<script lang="ts">
	import type { TextProps } from '@svarness/ui';
	import { aria, text_style } from './style.ts';

	let {
		content,
		children,
		onclick,
		role,
		level,
		checked,
		expanded,
		decorative,
		...rest
	}: TextProps = $props();

	const meaning = $derived({
		role,
		level,
		checked,
		expanded,
		decorative,
	});
</script>

{#snippet body()}
	{#if children}{@render children()}{:else}{content}{/if}
{/snippet}

{#if onclick}
	<div
		style="{text_style(rest)};cursor:pointer"
		role="button"
		{...aria(meaning, true)}
		tabindex="0"
		{onclick}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				onclick();
			}
		}}
	>
		{@render body()}
	</div>
{:else if role === 'checkbox'}
	<!-- The state is the role's; the drawn [x] is not read. -->
	<div style={text_style(rest) || undefined} {...aria(meaning)}>
		<span aria-hidden="true">{@render body()}</span>
	</div>
{:else}
	<div style={text_style(rest) || undefined} {...aria(meaning)}>
		{@render body()}
	</div>
{/if}
