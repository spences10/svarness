<script lang="ts">
	import type { Ask } from '@svarness/ask-user';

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

	let can_answer = $derived(picked.length > 0 || !!text.trim());

	function submit(event: SubmitEvent) {
		event.preventDefault();

		if (can_answer) answer(picked, text);
	}

	// Focuses the first choice, so the keyboard works at once, and lets Esc
	// dismiss from anywhere in the form.
	function keyboard(form: HTMLFormElement) {
		form.querySelector('input')?.focus();

		const escape = (event: KeyboardEvent) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			dismiss();
		};

		form.addEventListener('keydown', escape);

		return () => form.removeEventListener('keydown', escape);
	}
</script>

<form
	class="ask-user"
	aria-label="Question from the model"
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
				bind:value={text}
			/>
		{/if}
	</fieldset>
	<p class="ask-user-foot">
		<button type="submit" disabled={!can_answer}>Answer</button>
		<span>Esc dismisses; the model carries on without an answer</span>
	</p>
</form>
