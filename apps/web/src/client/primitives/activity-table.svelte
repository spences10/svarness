<script lang="ts" module>
	export type ActivityCell = {
		value: string | number;
		text?: string;
		title?: string;
		href?: string;
		inspect?: () => void;
		danger?: boolean;
	};

	export type ActivityRow = {
		id: string | number;
		cells: ActivityCell[];
		failed?: boolean;
		category?: string;
	};
</script>

<script lang="ts">
	import { getAbortSignal } from 'svelte';
	import Tooltips from './tooltips.svelte';

	let {
		search,
		label,
		headings,
		rows,
		category,
		initial = 0,
	}: {
		label: string;
		search?: (
			query: string,
			signal: AbortSignal,
		) => Promise<ReadonlySet<number>>;
		headings: string[];
		rows: ActivityRow[];
		category?: string;
		initial?: number;
	} = $props();

	let query = $state('');
	let selected = $state('');
	let failures = $state(false);
	let sort = $derived(initial);
	let descending = $state(true);

	const categories = $derived(
		[
			...new Set(rows.map((row) => row.category).filter(Boolean)),
		].sort(),
	);

	const collator = new Intl.Collator(undefined, { numeric: true });

	const needle = $derived(query.trim());

	const matching = $derived(
		search && needle ? search(needle, getAbortSignal()) : undefined,
	);

	function filter(ids?: ReadonlySet<number>) {
		const local = needle.toLowerCase();

		return rows
			.filter((row) => {
				if (failures && !row.failed) return false;

				if (selected && row.category !== selected) return false;

				if (ids) return ids.has(Number(row.id));

				return (
					!local ||
					row.cells.some(
						(cell) =>
							cell.title?.toLowerCase().includes(local) ||
							(cell.text ?? String(cell.value))
								.toLowerCase()
								.includes(local),
					)
				);
			})
			.sort((a, b) => {
				const x = a.cells[sort].value;
				const y = b.cells[sort].value;

				const diff =
					Number.isFinite(x) && Number.isFinite(y)
						? Number(x) - Number(y)
						: collator.compare(String(x), String(y));

				return descending ? -diff : diff;
			});
	}

	const batch = 100;
	let limit = $state(batch);
</script>

<div class="trace-controls">
	<input
		type="search"
		placeholder="Search {label}"
		aria-label="Search {label}"
		bind:value={query}
	/>
	{#if category}
		<select aria-label={category} bind:value={selected}>
			<option value="">All {category}</option>
			{#each categories as name (name)}<option value={name}>
					{name}
				</option>{/each}
		</select>
	{/if}
	<label>
		Sort <select bind:value={sort}>
			{#each headings as heading, i (heading)}<option value={i}>
					{heading}
				</option>{/each}
		</select>
	</label>
	<select aria-label="Order" bind:value={descending}>
		<option value={true}>Descending</option><option value={false}>
			Ascending
		</option>
	</select>
	<label>
		<input type="checkbox" bind:checked={failures} /> Failures only
	</label>
	{#if search}<span class="muted">
			Search JSON, e.g. <code>
				tool:read type:tool_end json:arguments.path=src
			</code>
		</span>{/if}
</div>
{#await matching}
	<p class="muted">Searching…</p>
{:then ids}
	{@render results(filter(ids))}
{:catch}
	<p class="muted">
		JSON search unavailable. Showing matching table cells.
	</p>
	{@render results(filter())}
{/await}

{#snippet results(filtered: ActivityRow[])}
	<span class="muted">{filtered.length} / {rows.length}</span>
	<Tooltips>
		{#snippet children(Trigger)}
			<div class="table-scroll">
				<table class="data-table" aria-label={label}>
					<thead>
						<tr>
							{#each headings as heading, i (heading)}
								{const direction = $derived(
									descending ? 'descending' : 'ascending',
								)}
								<th aria-sort={sort === i ? direction : undefined}>
									{heading}{#if sort === i}{descending
											? ' ↓'
											: ' ↑'}{/if}
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each filtered.slice(0, limit) as row (row.id)}
							<tr>
								{#each row.cells as cell, i (headings[i])}
									<td
										title={cell.title}
										class={{ danger: cell.danger }}
									>
										{#if cell.href}<a href={cell.href}>
												{cell.text ?? cell.value}
											</a>
										{:else if cell.inspect}
											<Trigger
												payload="Open JSON (Enter)"
												aria-keyshortcuts="Enter Space"
												onclick={cell.inspect}
											>
												{cell.text ?? cell.value}
											</Trigger>
										{:else}{cell.text ?? cell.value}{/if}
									</td>
								{/each}
							</tr>
						{:else}
							<tr>
								<td colspan={headings.length} class="muted">
									No matching {label}.
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/snippet}
	</Tooltips>
	{#if filtered.length > batch}
		<label>
			Rows <select bind:value={limit}>
				{#each [batch, 500, 1000] as size (size)}<option value={size}>
						{size}
					</option>{/each}
				<option value={Infinity}>All</option>
			</select>
		</label>
	{/if}
{/snippet}
