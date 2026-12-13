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

	const selected = $derived(
		launchers.findIndex(({ id }) => id === package_manager.current),
	);
</script>

<fieldset class="picker" style:--selected={selected}>
	<legend class="visually-hidden">{landing_copy.manager_label}</legend
	>
	{#each launchers as manager, index (manager.id)}
		<label class="option" style:grid-column={index + 1}>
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
		--gap: 0.25rem;
		display: inline-grid;
		grid-auto-columns: 1fr;
		gap: var(--gap);
		margin: 0;
		padding: 0.1875rem;
		border: 1px solid
			color-mix(in srgb, var(--border) 55%, transparent);
		border-radius: var(--radius);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
	}

	.picker::before {
		content: '';
		grid-area: 1 / 1;
		border-radius: calc(var(--radius) - 0.1875rem);
		background: var(--surface);
		box-shadow: inset 0 0 0 1px var(--accent);
		transform: translateX(
			calc(var(--selected) * (100% + var(--gap)))
		);
		transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
		pointer-events: none;
	}

	.option {
		position: relative;
		grid-row: 1;
		text-align: center;
	}

	.option span {
		display: block;
		padding: 0.375rem clamp(0.3125rem, 1.5vw, 0.625rem);
		border-radius: calc(var(--radius) - 0.1875rem);
		color: var(--muted);
		transition: color 150ms ease;
		cursor: pointer;
	}

	.option:hover span,
	input:checked + span {
		color: var(--text);
	}

	input:focus-visible + span {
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
