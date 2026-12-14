<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { site } from '#lib/site.ts';
	import SelectionPill from './selection-pill.svelte';

	// Fireworks, DeepSeek V4.1 Flash and Flash 1017 Ultra-fast. Three
	// attempts per endpoint per case in the held-out suite. Each pair is
	// the provider-reported USD and elapsed milliseconds for a passing run.
	const cases = [
		{
			id: 'rename-across-files',
			label: 'Rename a function',
			flash: [
				[0.003093672, 10135],
				[0.002218416, 8363],
				[0.002676876, 7255],
			],
			fast: [
				[0.008364912, 2283],
				[0.010936512, 3162],
				[0.007744128, 2266],
			],
		},
		{
			id: 'move-function-to-module',
			label: 'Move a function',
			flash: [
				[0.004181892, 12335],
				[0.002728368, 9972],
				[0.00339564, 12522],
			],
			fast: [
				[0.01165344, 4105],
				[0.01160496, 3791],
				[0.012260208, 4146],
			],
		},
		{
			id: 'find-user-email',
			label: 'Add a function',
			flash: [
				[0.0016122, 7111],
				[0.0018522, 7059],
				[0.002060688, 6740],
			],
			fast: [
				[0.008974416, 2862],
				[0.008029776, 3064],
				[0.007336128, 2727],
			],
		},
	] as const;

	const endpoints = [
		{ key: 'flash', label: 'Flash' },
		{ key: 'fast', label: 'Ultra-fast' },
	] as const;

	let selected = $state(0);
	const task = $derived(cases[selected]);

	const rows = $derived(
		endpoints.map(({ key, label }) => {
			const runs = task[key];

			return {
				label,
				cost:
					runs.reduce((total, [usd]) => total + usd, 0) / runs.length,
				time:
					runs.reduce((total, [, ms]) => total + ms, 0) /
					runs.length /
					1000,
			};
		}),
	);
</script>

<div class="min-w-0">
	<fieldset
		class="grid auto-cols-fr gap-(--gap) rounded-lg border p-1 font-mono text-sm [--gap:0.25rem] max-sm:text-xs"
	>
		<legend class="sr-only">Compare results by task</legend>
		<SelectionPill
			{selected}
			class="rounded-(--pill) bg-card inset-ring-link [--pill:calc(var(--radius)-0.25rem)]"
		/>
		{#each cases as item, index (item.id)}
			<label
				class="group relative row-start-1 grid cursor-pointer items-center text-center"
				style:grid-column={index + 1}
			>
				<input
					class="peer absolute inset-0 size-full cursor-pointer opacity-0"
					type="radio"
					name="task"
					bind:group={selected}
					value={index}
				/>
				<span
					class="block rounded-lg px-1 py-2 text-balance group-hover:text-foreground peer-checked:text-link peer-focus-visible:outline-2 peer-focus-visible:outline-foreground"
					>{item.label}</span
				>
			</label>
		{/each}
	</fieldset>

	<div aria-live="polite" aria-atomic="true">
		<table
			class="my-5 w-full table-fixed text-right font-mono text-sm tabular-nums max-sm:text-xs"
		>
			<caption class="sr-only"
				>{task.label} · Fireworks DeepSeek V4.1 Flash, three passing runs
				each</caption
			>
			<thead>
				<tr class="text-muted-foreground">
					<th scope="col" class="w-[30%] text-left font-normal"
						>Endpoint</th
					>
					<th scope="col" class="font-normal">Cost / pass</th>
					<th scope="col" class="font-normal">Time / run</th>
				</tr>
			</thead>
			<tbody>
				{#each rows as row (row.label)}
					<tr class="text-foreground">
						<th scope="row" class="pt-4 text-left font-medium"
							>{row.label}</th
						>
						{#each ['cost', 'time'] as metric (metric)}
							{@const cost = metric === 'cost'}
							{@const value = cost ? row.cost : row.time}
							{@const max = Math.max(
								...rows.map((item) => (cost ? item.cost : item.time)),
							)}
							<td class="pt-4 pl-3">
								{cost
									? `$${value.toFixed(4)}`
									: `${value.toFixed(1)}s`}
								<div
									aria-hidden="true"
									class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-card"
								>
									<div
										class={[
											'h-full rounded-full transition-[width] duration-300',
											cost ? 'bg-primary' : 'bg-link',
										]}
										style:width={`${(100 * value) / max}%`}
									></div>
								</div>
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="text-foreground">
			Flash cost <strong
				>{Math.round(100 * (1 - rows[0].cost / rows[1].cost))}% less</strong
			>. Ultra-fast finished
			<strong
				>{(rows[0].time - rows[1].time).toFixed(1)}s sooner</strong
			> on average.
		</p>
	</div>
	<p class="mt-3 text-sm">
		DeepSeek V4.1 Flash vs Flash 1017 Ultra-fast on Fireworks. Three
		attempts each, all passed. <a
			href={`${site.repository}/tree/main/packages/eval/cases/held-out/${task.id}`}
			>See the task and checks</a
		>
		or
		<a href={doc_path('workflows') + '#compare-two-models'}
			>compare your own models</a
		>.
	</p>
</div>
