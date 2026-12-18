<script lang="ts">
	import Tooltips from './tooltips.svelte';

	let {
		label,
		stats,
	}: {
		label: string;
		stats: readonly {
			label: string;
			value: string | number;
			detail: string;
			danger?: boolean;
		}[];
	} = $props();
</script>

<dl class="stat-tiles" aria-label={label}>
	<Tooltips>
		{#snippet children(Trigger)}
			{#each stats as stat (stat.label)}
				<div>
					<dt>{stat.label}</dt>
					<dd>
						{stat.value}
						<Trigger payload={stat.detail}>
							{#snippet child({ props })}
								<small {...props} class={{ danger: stat.danger }}>
									{stat.detail}
								</small>
							{/snippet}
						</Trigger>
					</dd>
				</div>
			{/each}
		{/snippet}
	</Tooltips>
</dl>
