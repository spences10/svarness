<script lang="ts">
	import { max_text, type Ask } from '@svarness/ask-user';
	import { answer_length_hint } from '@svarness/view';

	let {
		ask,
		answer,
		dismiss,
	}: {
		ask: Ask;
		answer: (picked: readonly string[], text: string) => void;
		dismiss: () => void;
	} = $props();

	let single = $state('');
	let many = $state<string[]>([]);
	let text = $state('');

	let picked = $derived.by(() => {
		if (ask.multiple) return many;

		return single ? [single] : [];
	});

	const length = $derived(text.trim().length);
	const error = $derived(answer_length_hint(length, max_text));

	const can_answer = $derived(
		!error && (picked.length > 0 || length > 0),
	);

	function submit(event: SubmitEvent) {
		event.preventDefault();

		if (can_answer) answer(picked, text);
	}

	// Focuses the first choice, so the keyboard works at once. From anywhere
	// in the form, Enter answers and Esc dismisses, as in the terminal's
	// panel; there is no Answer button (.agents/skills/ui-check).
	function keyboard(form: HTMLFormElement) {
		form.querySelector('input')?.focus();

		const keys = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				dismiss();
			} else if (
				event.key === 'Enter' &&
				!event.shiftKey &&
				!event.isComposing
			) {
				event.preventDefault();
				form.requestSubmit();
			}
		};

		form.addEventListener('keydown', keys);

		return () => form.removeEventListener('keydown', keys);
	}
</script>

<form
	class="ask-user"
	aria-label={ask.dismissed ? 'Question' : 'Question from the model'}
	{@attach keyboard}
	onsubmit={submit}
>
	<fieldset>
		<legend>{ask.question}</legend>
		{#each ask.options as option (option.label)}
			<label>
				{#if ask.multiple}
					<input
						type="checkbox"
						value={option.label}
						bind:group={many}
					/>
				{:else}
					<input
						type="radio"
						value={option.label}
						bind:group={single}
					/>
				{/if}
				<span>{option.label}</span>
				{#if option.description}
					<small>{option.description}</small>
				{/if}
			</label>
		{/each}
		{#if ask.free_text}
			<input
				type="text"
				class="ask-user-text"
				placeholder="Or type your own answer"
				aria-label="Your own answer"
				aria-invalid={!!error}
				bind:value={text}
			/>
		{/if}
	</fieldset>
	<p class="ask-user-foot" aria-live="polite">
		{#if error}{error}{:else}{ask.multiple
				? 'Space ticks · '
				: ''}Enter answers{can_answer
				? ''
				: ' once you choose or type one'}{/if} · Esc dismisses; {ask.dismissed ??
			'the model carries on without an answer'}
	</p>
</form>
