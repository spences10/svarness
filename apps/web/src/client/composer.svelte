<script lang="ts">
	import {
		chip_token,
		max_images,
	} from '@svarness/core/image-limits';
	import { after_reply_text } from '@svarness/view';
	import { onMount, tick } from 'svelte';
	import type { UploadImage } from '../wire';
	import {
		finalize,
		is_image_file,
		read_image,
		reject_reason,
		type Held,
	} from './attach';
	import {
		client_extensions,
		MountedClientExtensions,
	} from './extensions';

	let {
		busy,
		suggestion,
		session_name,
		onsend,
		onerror,
	}: {
		busy: boolean;
		// Ghost text the user can take with Tab. Empty when there is none.
		suggestion: string;
		// The session's name; empty before it has one.
		session_name: string;
		// steer: add to the running turn at its next tool step.
		onsend: (
			text: string,
			images: UploadImage[],
			steer: boolean,
		) => Promise<boolean>;
		onerror: (message: string) => void;
	} = $props();

	let text = $state('');
	let held = $state<Held[]>([]);
	let next = 1;
	let box: HTMLTextAreaElement | undefined;

	async function set_draft(next: string, caret: number) {
		text = next;
		await tick();
		box?.setSelectionRange(caret, caret);
	}

	const extensions = new MountedClientExtensions(client_extensions, {
		text: () => text,
		caret: () => box?.selectionStart ?? text.length,
		set: (next, caret) => void set_draft(next, caret),
		report: (message) => onerror(message),
	});

	onMount(() => {
		extensions.start();

		return () => extensions.dispose();
	});

	// While a turn runs the terminal queues it.
	async function send(steer = false) {
		const value = text.trim();

		if (!value) return;
		const final = finalize(value, held);

		if (await onsend(final.text, final.images, steer)) {
			text = '';
			held = [];
			next = 1;
		}
	}

	// Tab takes the ghost text, with the caret after it so the user can carry
	// on typing. `text` is bound, so the field holds the new value only after
	// the next tick, and setting the caret before then would be clamped to 0.
	const take_suggestion = (taken: string) =>
		set_draft(taken, taken.length);

	// Attaches the image files among `files`; says why for the others.
	export async function add_files(files: readonly File[]) {
		for (const file of files) {
			const reason = reject_reason(file, held.length);

			if (reason) {
				onerror(reason);

				if (is_image_file(file)) break;
				continue;
			}

			let image;

			try {
				image = await read_image(file);
			} catch {
				onerror(`${file.name}: could not be read.`);
				continue;
			}

			// Another file may have filled the last slot while this one read.
			if (held.length >= max_images) break;
			const token = chip_token(next++);
			held.push({ ...image, token });
			const at = box?.selectionEnd ?? text.length;
			const before = text.slice(0, at);
			const gap = before && !/\s$/u.test(before) ? ' ' : '';
			text = before + gap + token + ' ' + text.slice(at);
		}

		box?.focus();
	}

	// Puts a queued message and its images back to edit.
	export function edit(
		draft: string,
		images: readonly UploadImage[],
	) {
		held = images.map((image, i) => ({
			...image,
			token: chip_token(i + 1),
			url: `data:${image.mime};base64,${image.data}`,
		}));
		next = images.length + 1;
		text = draft;
		box?.focus();
	}

	function remove(held_image: Held) {
		held = held.filter((h) => h !== held_image);
		text = text.replace(held_image.token, '').replace(/ {2,}/gu, ' ');
	}

	// The ghost text stands in for the placeholder, so the two never overlap.
	const placeholder = $derived.by(() => {
		if (suggestion) return '';

		return busy
			? `Enter queues for ${after_reply_text} · Ctrl+Enter steers this turn`
			: 'Message · Enter sends, Shift+Enter adds a line · drop or paste an image';
	});
</script>

<div class="composer-box">
	{#if held.length}
		<ul class="attachments" aria-label="Attached images">
			{#each held as image (image.token)}
				<li>
					<img src={image.url} alt={image.name} />
					<span>{image.token} {image.name}</span>
					<button
						type="button"
						aria-label="Remove {image.name}"
						onclick={() => remove(image)}>×</button
					>
				</li>
			{/each}
		</ul>
	{/if}
	{#each extensions.forms as form (form.key)}
		<form.component {...form.props} />
	{/each}
	{#if extensions.title}
		<p class="extension-title" role="status">{extensions.title}</p>
	{/if}
	{#if session_name}
		<p class="session-name" title={session_name}>{session_name}</p>
	{/if}
	<form
		class="composer"
		onsubmit={(event) => {
			event.preventDefault();
			void send();
		}}
	>
		<div class="field">
			{#if !text && suggestion}
				<div class="ghost" aria-hidden="true">
					{suggestion}<span class="ghost-key"
						>{' · Tab takes it'}</span
					>
				</div>
			{/if}
			<textarea
				bind:this={box}
				bind:value={text}
				rows="2"
				{placeholder}
				aria-label="Message"
				onpaste={(event) => {
					const files = [...(event.clipboardData?.files ?? [])];
					if (!files.length) return;
					event.preventDefault();
					void add_files(files);
				}}
				onkeyup={(event) => {
					if (extensions.key(event)) event.preventDefault();
				}}
				onkeydown={(event) => {
					if (extensions.key(event)) {
						event.preventDefault();

						return;
					}

					if (
						event.key === 'Enter' &&
						!event.shiftKey &&
						!event.isComposing
					) {
						event.preventDefault();
						void send(event.ctrlKey);

						return;
					}

					if (
						event.key === 'Tab' &&
						!event.shiftKey &&
						!text &&
						suggestion
					) {
						// Ghost text is showing; Tab takes it. Enter still sends.
						event.preventDefault();
						void take_suggestion(suggestion);
					}
				}}></textarea>
		</div>
		{#each extensions.buttons as button (button.label)}
			<button
				type="button"
				class="extension-button"
				title={button.title}
				onclick={button.press}>{button.label}</button
			>
		{/each}
	</form>
</div>
