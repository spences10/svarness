<!-- npm, pnpm or bun: which one the install commands are written for. -->
<script lang="ts">
	import { landing_copy, launchers } from '#lib/messaging.ts';
	import {
		choose_package_manager,
		package_manager,
		restore_package_manager,
	} from '#lib/package-manager.svelte.ts';
	import { onMount } from 'svelte';

	onMount(restore_package_manager);
</script>

<fieldset class="picker">
	<legend class="visually-hidden">{landing_copy.manager_label}</legend
	>
	{#each launchers as manager (manager.id)}
		<label class="option">
			<input
				type="radio"
				name="package-manager"
				value={manager.id}
				checked={package_manager.current === manager.id}
				onchange={() => choose_package_manager(manager.id)}
			/>
			<span>{manager.id}</span>
		</label>
	{/each}
</fieldset>

<style>
	.picker {
		display: inline-flex;
		gap: 0.25rem;
		margin: 0 0 0.5rem;
		padding: 0.1875rem;
		border: 1px solid
			color-mix(in srgb, var(--border) 55%, transparent);
		border-radius: var(--radius);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
	}

	.option {
		position: relative;
		display: block;
	}

	.option span {
		display: block;
		padding: 0.25rem 0.75rem;
		border-radius: calc(var(--radius) - 0.1875rem);
		color: var(--muted);
		cursor: pointer;
	}

	.option:hover span {
		color: var(--text);
	}

	.option:has(input:checked) span {
		color: var(--text);
		background: var(--surface);
		box-shadow: inset 0 0 0 1px var(--accent);
	}

	.option:has(input:focus-visible) span {
		outline: 2px solid var(--text);
		outline-offset: 2px;
	}

	input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
</style>
