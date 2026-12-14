<script lang="ts">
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
	{#each stats as stat (stat.label)}
		<div>
			<dt>{stat.label}</dt>
			<dd>
				{stat.value}<small
					class={{ danger: stat.danger }}
					title={stat.detail}>{stat.detail}</small
				>
			</dd>
		</div>
	{/each}
</dl>
