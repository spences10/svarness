<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import {
		max_text,
		type Answer,
		type Ask,
		type Questions,
	} from '@svarness/ask-user';
	import { get_primitives } from '@svarness/ui';
	import { answer_length_hint } from '@svarness/presentation';
	import { onKeyPress } from 'opentui-svelte';
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import CommandPicker from '../../composer/command-picker.svelte';
	import { use_dimensions } from '../../dimensions.ts';
	import type { PanelProps } from '../extension.ts';

	let {
		questions,
		ask,
		theme,
	}: { questions: Questions; ask: Ask } & PanelProps = $props();

	// A panel is made for one question; the app makes another for the next.
	const { question, options } = untrack(() => ask);

	const other: Choice = {
		id: 'other',
		label: 'Other…',
		description: 'type your own answer',
	};

	const listed: Choice[] = options.map((option, i) => ({
		id: String(i),
		label: option.label,
		description: option.description ?? '',
	}));

	let filter = $state('');
	const ticked = new SvelteSet<string>();
	let typing = $state(false);

	let shown = $derived([
		...listed.filter((o) =>
			`${o.label} ${o.description}`
				.toLowerCase()
				.includes(filter.toLowerCase()),
		),
		...(ask.free_text ? [other] : []),
	]);

	let checked = $derived<ReadonlyMap<string, boolean>>(
		new Map(listed.map((o) => [o.id, ticked.has(o.id)])),
	);

	const picked = $derived(
		listed.flatMap((o) => (ticked.has(o.id) ? [o.label] : [])),
	);

	// Questions validates the answer and notifies the panel host on success.
	// A rejected answer must leave the editor and ticks in place.
	function finish(answer: Answer) {
		questions.answer(ask.id, answer);
	}

	const { Box, Text, Input, text_width } = get_primitives();
	let text = $state('');

	const error = $derived(
		answer_length_hint(text.trim().length, max_text),
	);

	function toggle(option: Choice) {
		if (!ticked.delete(option.id)) ticked.add(option.id);
	}

	function choose(option: Choice) {
		if (option === other) {
			text = '';
			typing = true;
		} else
			finish({
				kind: 'answered',
				picked: picked.length ? picked : [option.label],
			});
	}

	function typed() {
		const words = text.trim();

		if (words) finish({ kind: 'answered', picked, text: words });
		else typing = false;
	}

	onKeyPress((key) => {
		if (!typing || key.name !== 'escape') return;
		typing = false;
		key.preventDefault();
	});

	// OpenTUI sizes a picker to its rows, not its title. Give both views
	// the same width and reserve a corner, rule and space at each end.
	const dimensions = use_dimensions();
	const width = $derived(Math.min(78, dimensions.width));

	const fits = $derived(
		!question.includes('\n') && text_width(question) <= width - 6,
	);

	const title = $derived(fits ? ` ${question} ` : ' Question ');

	const frame = $derived({
		border: true,
		borderColor: theme.border,
		backgroundColor: theme.surface,
		paddingX: 1,
		flexShrink: 0,
	});
</script>

<Box {width} flexShrink={0}>
	{#if !fits}
		<Box {...frame}>
			<Text pre wrap fg={theme.text} content={question} />
		</Box>
	{/if}
	{#if typing}
		<Box {...frame} {title} titleColor={theme.accent}>
			<!-- OpenTUI otherwise truncates at 1000 before Questions can validate. -->
			<Input
				focused
				value={text}
				max_length={Number.MAX_SAFE_INTEGER}
				oninput={(value) => (text = value)}
				placeholder="Your answer…"
				fg={theme.text}
				bg={theme.surface}
				onsubmit={typed}
			/>
			<Text
				wrap
				fg={error ? theme.danger : theme.muted}
				content={`${error || 'Enter answer'} · Esc back to the list`}
			/>
		</Box>
	{:else}
		<CommandPicker
			{title}
			options={shown}
			{theme}
			checked={ask.multiple ? checked : undefined}
			ontoggle={ask.multiple ? toggle : undefined}
			onfilter={(text) => (filter = text)}
			placeholder={ask.multiple
				? 'Type to filter · Space ticks, Enter answers'
				: 'Type to filter…'}
			onchoose={choose}
			onclose={() => finish({ kind: 'dismissed' })}
		/>
	{/if}
</Box>
