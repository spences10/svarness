<script lang="ts">
	import type { WidgetRecord } from '@svarness/core';
	import {
		ago_short,
		check_failed_text,
		check_passed_text,
		check_widget_data,
		clip_segments,
		code_lines,
		file_widget_data,
		git_tone,
		git_widget_data,
		path_language,
		token_color,
		widget_args_text,
		widget_file_lines,
		widget_git_entries,
		widget_text_lines,
		widget_tone,
		type CodeColors,
		type Segment,
	} from '@svarness/view';
	import { directive_data } from './data.ts';
	import { get_primitives } from './primitives.ts';
	import { ticker } from './ticker.ts';
	import Usage from './usage.svelte';

	let {
		widget,
		theme,
		onclose,
		onpin,
		width,
	}: {
		widget: WidgetRecord;
		theme: CodeColors;
		// Present: a × in the header stops and unpins the widget.
		onclose?: () => void;
		// Present on a live widget: a pin control in the header (Ctrl+P pins the newest).
		onpin?: () => void;
		// Cells for the widget's content; the pinned column passes its own.
		width?: number;
	} = $props();

	const { Box, Text, Span, text_room, text_width } = get_primitives();

	const app_room = text_room();

	// Where the app gives no room to fit text in, headers and code keep to this.
	const fallback_room = 40;

	const room = $derived(width ?? app_room() ?? fallback_room);

	const data = directive_data();
	const clock = ticker(1000);

	const live = $derived(widget.live !== false);

	const color = $derived(
		theme[widget_tone(live, widget.value.status)],
	);

	const args = $derived(widget_args_text(widget.args));

	// Only a live widget reads the clock, so an ended one does not tick.
	const updated = $derived(
		live
			? ago_short(
					widget.updated_at,
					(data.now ?? (() => (clock(), Date.now())))(),
				)
			: '',
	);

	// The header stays on one line: the arguments (the file name) give way with an ellipsis.
	const tail = $derived(live ? updated : 'last value');

	const head_args = $derived.by(() => {
		if (!args) return '';
		const controls = (onpin && live ? 8 : 0) + (onclose ? 2 : 0);
		const fixed = `● ${live ? 'live' : 'ended'} · ${widget.source}  · ${tail}`;
		const space = room - controls - text_width(fixed);

		return clip_segments(
			[{ text: args }],
			Math.max(3, space),
			text_width,
		)
			.map((x) => x.text)
			.join('');
	});

	const file = $derived(file_widget_data(widget.value.data));
	const git = $derived(git_widget_data(widget.value.data));
	const check = $derived(check_widget_data(widget.value.data));

	// Highlighted as one text so a block comment colours across its lines.
	const file_lines = $derived(
		code_lines(
			(file?.text ?? '').replaceAll('\t', '  '),
			path_language(file?.path ?? ''),
		),
	);

	const gutter = $derived(String(file_lines.length).length);

	const file_title = $derived(
		`${file?.path} · ${file?.lines} ${file?.lines === 1 ? 'line' : 'lines'}`,
	);

	// Longer code ends in an ellipsis instead of wrapping.
	const clipped = (segments: readonly Segment[], lead: string) =>
		clip_segments(
			segments,
			Math.max(4, room - text_width(lead)),
			text_width,
		);
</script>

<Box
	marginTop={1}
	border={['left']}
	borderColor={color}
	paddingX={1}
	flexShrink={0}
	backgroundColor={theme.surface}
>
	<Box flexDirection="row" flexShrink={0}>
		<Box flexGrow={1} flexShrink={1}>
			<Text pre fg={theme.muted}
				><Span fg={color}>●</Span>{' '}{live
					? 'live'
					: 'ended'}{' · '}<Span bold fg={theme.text}
					>{widget.source}</Span
				>{head_args ? ' ' + head_args : ''}{' · '}{tail}</Text
			>
		</Box>
		{#if onpin && live}
			<Box paddingLeft={1} flexShrink={0}>
				<Text fg={theme.accent} onclick={onpin} content="pin ^P" />
			</Box>
		{/if}
		{#if onclose}
			<Box paddingLeft={1} flexShrink={0}>
				<Text fg={theme.muted} onclick={onclose} content="×" />
			</Box>
		{/if}
	</Box>
	{#if widget.value.status === 'error'}
		<Text wrap pre fg={theme.danger} content={widget.value.text} />
	{:else if widget.source === 'file'}
		{#if file}
			<Text pre fg={theme.muted} content={file_title} />
			<Box flexShrink={0} scroll_x>
				{#each file_lines.slice(0, widget_file_lines) as row, i (i)}
					{@const lead = String(i + 1).padStart(gutter) + ' │ '}
					<Text pre fg={theme.text}
						><Span fg={theme.muted}>{lead}</Span
						>{#each clipped(row, lead) as segment, j (j)}<Span
								fg={token_color(segment.token, theme)}
								>{segment.text}</Span
							>{/each}</Text
					>
				{/each}
			</Box>
			{#if (file.lines ?? 0) > widget_file_lines}
				<Text
					fg={theme.muted}
					content={`… ${(file.lines ?? 0) - widget_file_lines} more lines`}
				/>
			{/if}
		{:else}
			<Text
				fg={theme.muted}
				content={widget.value.text || 'Reading…'}
			/>
		{/if}
	{:else if widget.source === 'git_status'}
		{#if git}
			<Text fg={theme.text}
				><Span fg={theme.muted}>branch</Span>
				{git.branch}{git.entries.length ? '' : ' · clean'}</Text
			>
			{#each git.entries.slice(0, widget_git_entries) as entry, i (i)}
				<Text pre fg={theme.text}
					><Span fg={theme[git_tone(entry.status)]}
						>{entry.status.padEnd(2)}</Span
					>{' '}{entry.path}</Text
				>
			{/each}
			{#if git.entries.length > widget_git_entries}
				<Text
					fg={theme.muted}
					content={`… ${git.entries.length - widget_git_entries} more`}
				/>
			{/if}
		{:else}
			<Text
				fg={theme.muted}
				content={widget.value.text || 'Reading…'}
			/>
		{/if}
	{:else if widget.source === 'check'}
		{#if check}
			{@const passed = check.exit_code === 0}
			<Text fg={passed ? theme.success : theme.danger}
				><Span bold
					>{passed ? check_passed_text : check_failed_text}</Span
				>
				<Span fg={theme.muted}
					>{check.command} · exit {check.exit_code ?? 'none'}</Span
				></Text
			>
			{#if check.output}
				<Text pre fg={theme.text} content={check.output} />
			{/if}
		{:else}
			<Text fg={theme.warning} content={widget.value.text} />
		{/if}
	{:else if widget.source === 'usage' && live}
		<!-- Live: the usage directive re-reads when a turn ends. -->
		<Usage
			args={{
				scope:
					widget.args.scope === 'workspace' ? 'workspace' : 'session',
			}}
			{theme}
		/>
	{:else}
		<Text
			wrap
			pre
			fg={theme.text}
			content={widget.value.text
				.split('\n')
				.slice(0, widget_text_lines)
				.join('\n')}
		/>
	{/if}
</Box>
