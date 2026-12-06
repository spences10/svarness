<script lang="ts">
	import { max_images, type UploadImage } from '../wire';
	import {
		accept_types,
		chip_token,
		finalize,
		is_image_file,
		read_image,
		reject_reason,
		type Held,
	} from './attach';

	let {
		busy,
		onsend,
		onerror,
	}: {
		busy: boolean;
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
	let picker: HTMLInputElement | undefined;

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
	<form
		class="composer"
		onsubmit={(event) => {
			event.preventDefault();
			void send();
		}}
	>
		<textarea
			bind:this={box}
			bind:value={text}
			rows="2"
			placeholder={busy
				? 'Enter queues for after the reply · Alt+Enter steers this turn'
				: 'Message · Enter sends, Shift+Enter adds a line · drop or paste an image'}
			aria-label="Message"
			onpaste={(event) => {
				const files = [...(event.clipboardData?.files ?? [])];
				if (!files.length) return;
				event.preventDefault();
				void add_files(files);
			}}
			onkeydown={(event) => {
				if (
					event.key === 'Enter' &&
					!event.shiftKey &&
					!event.isComposing
				) {
					event.preventDefault();
					void send(event.altKey);
				}
			}}></textarea>
		<input
			bind:this={picker}
			type="file"
			accept={accept_types}
			multiple
			hidden
			onchange={(event) => {
				void add_files([...(event.currentTarget.files ?? [])]);
				event.currentTarget.value = '';
			}}
		/>
		{#if busy}<button
				type="button"
				title="Add to this turn at its next tool step (Alt+Enter)"
				onclick={() => void send(true)}>Steer</button
			>{/if}
		<button
			type="button"
			aria-label="Attach image"
			title="Attach image"
			onclick={() => picker?.click()}>Attach</button
		>
	</form>
</div>
