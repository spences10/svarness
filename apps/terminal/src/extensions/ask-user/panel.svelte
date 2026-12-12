<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import {
		max_text,
		type Answer,
		type Ask,
		type Questions,
	} from '@svarness/ask-user';
	import { answer_length_hint } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { untrack } from 'svelte';
	import CommandPicker from '../../composer/command-picker.svelte';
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
	let ticked = $state.raw<ReadonlySet<string>>(new Set());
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

	const labels = (ids: ReadonlySet<string>) =>
		listed.flatMap((o) => (ids.has(o.id) ? [o.label] : []));

	// Questions validates the answer and notifies the panel host on success.
	// A rejected answer must leave the editor and ticks in place.
	function finish(answer: Answer) {
		questions.answer(ask.id, answer);
	}

	let error = $state('');

	function toggle(option: Choice) {
		const next = new Set(ticked);

		if (!next.delete(option.id)) next.add(option.id);
		ticked = next;
	}

	function choose(option: Choice) {
		if (option === other) {
			error = '';
			typing = true;
		} else if (!ask.multiple)
			finish({ kind: 'answered', picked: [option.label] });
		else
			finish({
				kind: 'answered',
				picked: ticked.size ? labels(ticked) : [option.label],
			});
	}

	function typed(text: string) {
		const words = text.trim();

		if (words)
			finish({
				kind: 'answered',
				picked: ask.multiple ? labels(ticked) : [],
				text: words,
			});
		else typing = false;
	}

	onKeyPress((key) => {
		if (!typing || key.name !== 'escape') return;
		typing = false;
		key.preventDefault();
	});

	// The title holds one line of 72 characters. A longer question, or one
	// of several lines (merging a branch lists its files), shows whole above
	// the choices.
	const fits = !question.includes('\n') && question.length <= 72;
	const title = fits ? ` ${question} ` : ' Question ';
</script>

{#if !fits}
	<box
		border
		borderColor={theme.border}
		backgroundColor={theme.surface}
		paddingX={1}
		flexShrink={0}
	>
		<text fg={theme.text} wrapMode="word" content={question}></text>
	</box>
{/if}
{#if typing}
	<box
		{title}
		titleColor={theme.accent}
		border
		borderColor={theme.border}
		backgroundColor={theme.surface}
		paddingX={1}
		flexShrink={0}
	>
		<!-- OpenTUI otherwise truncates at 1000 before Questions can validate. -->
		<input
			focused
			maxLength={Number.MAX_SAFE_INTEGER}
			onInput={(text) =>
				(error = answer_length_hint(text.trim().length, max_text))}
			placeholder="Your answer…"
			textColor={theme.text}
			focusedTextColor={theme.text}
			focusedBackgroundColor={theme.surface}
			onSubmit={typed}
		/>
		<text
			fg={error ? theme.danger : theme.muted}
			content={`${error || 'Enter answer'} · Esc back to the list`}
		></text>
	</box>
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
