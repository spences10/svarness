<script lang="ts">
	import type { WidgetRecord } from '@svarness/core';
	import { get_app } from '../context.ts';
	import {
		ago_short,
		check_failed_text,
		check_passed_text,
		code_lines,
		compact,
		git_tone,
		money,
		path_language,
		scope_label,
		seconds,
		widget_args_text,
		widget_tone,
	} from '@svarness/view';

	let {
		widget,
		onclose,
		onpin,
	}: {
		widget: WidgetRecord;
		onclose?: () => void;
		// Present: a pin button in the header moves a live widget to the pinned area.
		onpin?: () => void;
	} = $props();

	const app = get_app();
	const live = $derived(widget.live !== false);
	const tone = $derived(widget_tone(live, widget.value.status));
	const args = $derived(widget_args_text(widget.args));

	// Only a live widget reads the clock, so an ended one does not tick.
	const updated = $derived(
		live ? ago_short(widget.updated_at, app.now()) : '',
	);

	const shown_file = 40;
	const shown_git = 20;
	const data = $derived(widget.value.data);

	const file = $derived(
		data as
			| { path?: string; lines?: number; text?: string }
			| undefined,
	);

	const file_lines = $derived(
		code_lines(
			(file?.text ?? '').replaceAll('\t', '  '),
			path_language(file?.path ?? ''),
		),
	);

	const git = $derived(
		data as
			| {
					branch?: string;
					entries?: { status: string; path: string }[];
			  }
			| undefined,
	);

	const check = $derived(
		data as
			| {
					command: string;
					exit_code: number | null;
					output: string;
			  }
			| undefined,
	);

	const totals = $derived(
		(
			data as
				| {
						scope?: string;
						totals?: {
							turns: number;
							requests: number;
							tools: number;
							input_tokens: number;
							output_tokens: number;
							cost_usd: number;
							duration_ms: number;
						};
				  }
				| undefined
		)?.totals,
	);
</script>

<section class="card widget tone-{tone}">
	<header class="muted">
		<span class="dot">●</span>
		{live ? 'live' : 'ended'} ·
		<strong class="text">{widget.source}</strong>{#if args}<span
				class="args"
				title={args}>{args}</span
			>{/if}
		<span class="age">· {live ? updated : 'last value'}</span>
		{#if onpin && live}
			<button
				type="button"
				class="unpin"
				aria-label="Pin widget"
				title="Pin beside the conversation (Ctrl+P in the terminal)"
				onclick={onpin}>pin</button
			>
		{/if}
		{#if onclose}
			<button
				type="button"
				class="unpin"
				aria-label="Unpin widget"
				title="Stop and unpin"
				onclick={onclose}>×</button
			>
		{/if}
	</header>
	{#if widget.value.status === 'error'}
		<p class="danger">{widget.value.text}</p>
	{:else if widget.source === 'file'}
		{#if file?.text !== undefined || file?.path}
			<p class="muted">
				{file.path} · {file.lines}
				{file.lines === 1 ? 'line' : 'lines'}
			</p>
			<pre
				class="file">{#each file_lines.slice(0, shown_file) as line, i (i)}<span
						class="muted">{String(i + 1).padStart(3) + ' │ '}</span
					>{#each line as segment, j (j)}{#if segment.token}<span
								class="tok-{segment.token}">{segment.text}</span
							>{:else}{segment.text}{/if}{/each}{'\n'}{/each}</pre>
			{#if (file.lines ?? 0) > shown_file}<p class="muted">
					… {(file.lines ?? 0) - shown_file} more lines
				</p>{/if}
		{:else}
			<p class="muted">{widget.value.text || 'Reading…'}</p>
		{/if}
	{:else if widget.source === 'git_status'}
		{#if git}
			<p>
				<span class="muted">branch</span>
				{git.branch}{git.entries?.length ? '' : ' · clean'}
			</p>
			<ul class="plain">
				{#each (git.entries ?? []).slice(0, shown_git) as entry, i (i)}
					<li>
						<code class={git_tone(entry.status)}>{entry.status}</code>
						{entry.path}
					</li>
				{/each}
			</ul>
			{#if (git.entries?.length ?? 0) > shown_git}<p class="muted">
					… {(git.entries?.length ?? 0) - shown_git} more
				</p>{/if}
		{:else}
			<p class="muted">{widget.value.text || 'Reading…'}</p>
		{/if}
	{:else if widget.source === 'check'}
		{#if check}
			<p class={check.exit_code === 0 ? 'success' : 'danger'}>
				<strong
					>{check.exit_code === 0
						? check_passed_text
						: check_failed_text}</strong
				>
				<span class="muted"
					>{check.command} · exit {check.exit_code ?? 'none'}</span
				>
			</p>
			{#if check.output}<pre class="output">{check.output}</pre>{/if}
		{:else}
			<p class="warning">{widget.value.text}</p>
		{/if}
	{:else if widget.source === 'usage' && totals}
		<p class="usage">
			<span class="muted"
				>{scope_label(
					widget.args.scope === 'workspace' ? 'workspace' : 'session',
				)} ·</span
			>
			{totals.turns}
			{totals.turns === 1 ? 'turn' : 'turns'} · {totals.requests}
			{totals.requests === 1 ? 'request' : 'requests'} · {totals.tools}
			tool calls · {compact(totals.input_tokens)} in / {compact(
				totals.output_tokens,
			)} out{totals.cost_usd ? ' · ' + money(totals.cost_usd) : ''} · {seconds(
				totals.duration_ms,
			)}
		</p>
	{:else}
		<pre class="output">{widget.value.text
				.split('\n')
				.slice(0, 12)
				.join('\n')}</pre>
	{/if}
</section>
