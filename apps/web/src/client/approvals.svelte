<script lang="ts">
	import {
		activity_field,
		approval_fields,
		approval_title,
		type ApprovalKey,
	} from '@svarness/view';
	import { onMount } from 'svelte';
	import type { Session } from './store.svelte.ts';

	let { session }: { session: Session } = $props();

	onMount(() => {
		void session.act({ action: 'refresh_approvals' });
	});

	type Choice = ApprovalKey | typeof activity_field.key;

	const current = (key: Choice) =>
		key === 'activity_display'
			? session.activity_display
			: session.approvals?.[key];

	async function choose(key: Choice, select: HTMLSelectElement) {
		const value = select.value;
		// The server owns the value; a refused change leaves it as it was.
		select.value = current(key) ?? '';

		if (key === 'activity_display')
			await session.act({ action: 'set_activity', value });
		else await session.act({ action: 'set_approval', key, value });
	}
</script>

<main class="approvals">
	<h1>{approval_title} · {activity_field.label}</h1>
	{#if !session.approvals}<p>
			Approval settings are unavailable.
		</p>{/if}
	{#each [...approval_fields, activity_field] as field (field.key)}
		{#if current(field.key) !== undefined}
			<label
				>{field.label}
				<select
					value={current(field.key)}
					onchange={(e) => void choose(field.key, e.currentTarget)}
				>
					{#each field.options as option (option.value)}<option
							value={option.value}>{option.label}</option
						>{/each}
				</select></label
			>
			<p>{field.hint}</p>
		{/if}
	{/each}
</main>

<style>
	.approvals {
		padding: 1rem;
		overflow: auto;
	}
	label {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
		font-weight: bold;
	}
	p {
		max-width: 65ch;
		margin: 0.4rem 0 1.2rem;
	}
</style>
