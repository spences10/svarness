<script lang="ts">
	import MentionPicker from '@svarness/ui/mention-picker.svelte';
	import MentionSummary from '@svarness/ui/mention-summary.svelte';
	import {
		css_code_colors,
		insert_mention,
		keystroke_from_dom,
		mention_at,
		type MentionSource,
	} from '@svarness/view';
	import { onMount } from 'svelte';
	import type { WireMessage } from '../wire/index.ts';

	let {
		box,
		text,
		messages,
		set,
	}: {
		box: HTMLTextAreaElement;
		text: string;
		messages: readonly WireMessage[];
		set: (text: string, caret: number) => Promise<void>;
	} = $props();

	const source: MentionSource = {
		async list_files(directory, signal) {
			const result = await fetch(
				'/api/mentions?' + new URLSearchParams({ directory }),
				{ signal },
			);

			if (!result.ok) throw new Error();

			return result.json();
		},
		async read_file(path, signal) {
			const result = await fetch(
				'/file?' + new URLSearchParams({ path }),
				{ signal },
			);

			if (!result.ok) throw new Error();

			return result.text();
		},
	};

	let picker = $state<MentionPicker>();
	let caret = $state(0);
	let dismissed = $state<string>();
	let dimensions = $state({ width: 80, height: 24 });

	const mention = $derived(
		text !== dismissed ? mention_at(text, caret) : undefined,
	);

	onMount(() => {
		const field = box;

		const sync = () => {
			caret = field.selectionStart;

			if (field.value !== dismissed) dismissed = undefined;
		};

		const resize = new ResizeObserver(() => {
			const style = getComputedStyle(field);
			dimensions = {
				width: Math.floor(
					field.clientWidth / (parseFloat(style.fontSize) * 0.62),
				),
				height: Math.floor(
					window.innerHeight / (parseFloat(style.lineHeight) || 20),
				),
			};
		});

		resize.observe(field);
		field.addEventListener('input', sync);
		field.addEventListener('selectionchange', sync);
		sync();

		return () => {
			resize.disconnect();
			field.removeEventListener('input', sync);
			field.removeEventListener('selectionchange', sync);
		};
	});

	export function key(event: KeyboardEvent) {
		const press = keystroke_from_dom(event);

		return press && picker?.key(press);
	}

	function choose(path: string, browse: boolean) {
		if (!mention) return;
		const next = insert_mention(text, mention, path, browse);
		dismissed = browse ? undefined : next.text;
		caret = next.caret;
		void set(next.text, next.caret);
		box?.focus();
	}
</script>

{#if mention}
	<MentionPicker
		bind:this={picker}
		{mention}
		{messages}
		{source}
		{dimensions}
		theme={css_code_colors}
		onchoose={choose}
		onclose={() => {
			dismissed = text;
			box?.focus();
		}}
	/>
{:else}
	<MentionSummary
		draft={text}
		theme={css_code_colors}
		width={dimensions.width}
	/>
{/if}
