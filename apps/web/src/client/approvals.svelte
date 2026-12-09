<script lang="ts">
	import {
		approval_fields,
		approval_title,
		type ApprovalKey,
	} from '@svarness/view';
	import { onMount } from 'svelte';
	import type { Session } from './store.svelte';

	let { session }: { session: Session } = $props();

	onMount(() => {
		void session.act({ action: 'refresh_approvals' });
	});

	async function choose(key: ApprovalKey, event: Event) {
		// SAFETY: choose is only bound to the onchange of a <select>.
		const select = event.currentTarget as HTMLSelectElement;
		const value = select.value;
		// The server owns the value. A declined policy proposal changes nothing.
		select.value = session.approvals![key];

		if (
			(await session.act({ action: 'set_approval', key, value })) &&
			key === 'review_outside'
		)
			location.hash = '#/';
	}
</script>

<main class="approvals">
	<h1>{approval_title}</h1>
	{#if session.approvals}
		{#each approval_fields as field (field.key)}
			<label
				>{field.label}
				<select
					value={session.approvals[field.key]}
					disabled={field.key === 'review_outside' &&
						!!session.approvals.outside_lock}
					onchange={(e) => void choose(field.key, e)}
				>
					{#each field.options as option (option.value)}<option
							value={option.value}>{option.label}</option
						>{/each}
				</select></label
			>
			<p>{field.hint}</p>
			{#if field.key === 'review_outside' && session.approvals.outside_lock}<p
					class="warning"
				>
					{session.approvals.outside_lock}
				</p>{/if}
		{/each}
	{:else}<p>Approval settings are unavailable.</p>{/if}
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
