<script lang="ts">
	import {
		chip_token,
		max_images,
	} from '@svarness/core/image-limits';
	import {
		after_reply_text,
		hidden_lines_text,
	} from '@svarness/view';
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
		text = $bindable(''),
		held = $bindable<Held[]>([]),
		next = $bindable(1),
		busy,
		status,
		waiting = false,
		suggestion,
		session_name,
		read_only = '',
		panel_hint = '',
		onsend,
		onerror,
		onkey,
	}: {
		text?: string;
		held?: Held[];
		next?: number;
		busy: boolean;
		// What the app is doing, on the left of the top border as in the
		// terminal (status_words); "Ready" shows nothing.
		status: string;
		// The turn waits at its round limit: Enter on an empty draft continues.
		waiting?: boolean;
		// Ghost text the user can take with Tab. Empty when there is none.
		suggestion: string;
		// The session's name; empty before it has one.
		session_name: string;
		// Why nothing can be sent now, as an ended agent's transcript shows.
		read_only?: string;
		panel_hint?: string;
		// steer: add to the running turn at its next tool step.
		onsend: (
			text: string,
			images: UploadImage[],
			steer: boolean,
		) => Promise<boolean>;
		onerror: (message: string) => void;
		// The terminal's keys for the turn and the session, sent as actions.
		onkey: (
			key: 'stop' | 'continue' | 'toggle_mode' | 'undo',
		) => void;
	} = $props();

	let box: HTMLTextAreaElement | undefined;

	// The draft's lines the box cannot show: past its height cap the textarea
	// scrolls itself, so only its own metrics know how many there are.
	let hidden = $state({ count: 0, above: false });

	async function set_draft(next: string, caret: number) {
		text = next;
		await tick();
		box?.setSelectionRange(caret, caret);
		measure();
	}

	function measure() {
		if (!box) return;

		const style = getComputedStyle(box);
		const line = parseFloat(style.lineHeight);

		const padding =
			(parseFloat(style.paddingTop) || 0) +
			(parseFloat(style.paddingBottom) || 0);

		if (!line) return;

		const rows = (height: number) =>
			Math.max(0, Math.round((height - padding) / line));

		const above = Math.max(0, Math.round(box.scrollTop / line));

		const below = Math.max(
			0,
			rows(box.scrollHeight) - above - rows(box.clientHeight),
		);

		hidden = above
			? { count: above, above: true }
			: { count: below, above: false };
	}

	const extensions = new MountedClientExtensions(client_extensions, {
		text: () => text,
		caret: () => box?.selectionStart ?? text.length,
		set: (next, caret) => void set_draft(next, caret),
		report: (message) => onerror(message),
	});

	// What the border's title shows: a busy extension first (Listening…),
	// then the app's status, then the draft's lines that are out of view.
	const title = $derived(
		[
			extensions.title || (status === 'Ready' ? '' : status),
			hidden.count
				? hidden_lines_text(hidden.count, hidden.above)
				: '',
		]
			.filter(Boolean)
			.join(' · '),
	);

	// The keys under the composer, as the terminal's key line names them.
	const key_line = $derived(
		[
			!busy && suggestion && 'Tab take suggestion',
			...(busy
				? ['Enter queue', '^Enter steer', 'Esc stop']
				: ['⇧Tab mode', '^Z undo']),
		]
			.filter(Boolean)
			.join(' · '),
	);

	// Esc, Shift+Tab, Ctrl+Z and Enter on an empty draft act on the turn
	// and session, as in the terminal. True when the key was used.
	function turn_key(event: KeyboardEvent): boolean {
		const empty = !text.trim();

		if (event.key === 'Escape' && (busy || waiting)) onkey('stop');
		else if (event.key === 'Tab' && event.shiftKey)
			onkey('toggle_mode');
		else if (event.key === 'z' && event.ctrlKey && empty && !busy)
			onkey('undo');
		else if (
			event.key === 'Enter' &&
			!event.shiftKey &&
			empty &&
			waiting
		)
			onkey('continue');
		else return false;

		return true;
	}

	onMount(() => {
		extensions.start();

		// The box grows with the draft as it is typed, and past its cap the
		// textarea scrolls: both change how much of it is out of view.
		box?.addEventListener('input', measure);
		box?.addEventListener('scroll', measure);

		const resized = new ResizeObserver(measure);

		if (box) resized.observe(box);
		measure();

		return () => {
			box?.removeEventListener('input', measure);
			box?.removeEventListener('scroll', measure);
			resized.disconnect();
			extensions.dispose();
		};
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

	export const focus = () => box?.focus();

	// True while an extension waits for the user, e.g. a question.
	export const waiting_for_user = () => extensions.waiting;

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
		void set_draft(draft, draft.length);
		box?.focus();
	}

	function remove(held_image: Held) {
		held = held.filter((h) => h !== held_image);
		text = text.replace(held_image.token, '').replace(/ {2,}/gu, ' ');
	}

	// The ghost text stands in for the placeholder, so the two never overlap.
	const placeholder = $derived.by(() => {
		if (read_only) return read_only;

		if (suggestion) return '';

		const keys = busy
			? `Enter queues for ${after_reply_text} · Ctrl+Enter steers this turn`
			: 'Message · Enter sends, Shift+Enter adds a line · drop or paste an image';

		return [keys, ...extensions.hints].join(' · ');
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
	<form
		class="composer"
		onsubmit={(event) => {
			event.preventDefault();
			void send();
		}}
	>
		<div class="field">
			{#if title}
				<span class="frame-title" role="status">{title}</span>
			{/if}
			{#if session_name}
				<span class="frame-name" title={session_name}
					>{session_name}</span
				>
			{/if}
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
					if (extensions.key(event) || turn_key(event)) {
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
	</form>
	<p class="key-line">{panel_hint || key_line}</p>
</div>
