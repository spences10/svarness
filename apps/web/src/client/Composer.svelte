<script lang="ts">
	let {
		busy,
		onsend,
	}: { busy: boolean; onsend: (text: string) => Promise<boolean> } =
		$props();

	let text = $state('');

	async function send() {
		const value = text.trim();
		if (!value || busy) return;
		if (await onsend(value)) text = '';
	}
</script>

<form
	class="composer"
	onsubmit={(event) => {
		event.preventDefault();
		void send();
	}}
>
	<textarea
		bind:value={text}
		rows="2"
		placeholder="Message · Enter sends, Shift+Enter adds a line"
		aria-label="Message"
		onkeydown={(event) => {
			if (
				event.key === 'Enter' &&
				!event.shiftKey &&
				!event.isComposing
			) {
				event.preventDefault();
				void send();
			}
		}}></textarea>
	<button type="submit" disabled={busy || !text.trim()}>Send</button>
</form>
