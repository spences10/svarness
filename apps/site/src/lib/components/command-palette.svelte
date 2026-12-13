<script lang="ts">
	import { search_href } from '#lib/docs/links.ts';
	import { doc_search_sections as sections } from '#lib/docs/sections.svelte.ts';
	import { chrome_copy, docs_copy } from '#lib/messaging.ts';
	import { package_manager } from '#lib/package-manager.svelte.ts';
	import { palette_actions, palette_results } from '#lib/palette.ts';
	import type { SiteTheme } from '#lib/themes.ts';
	import { beforeNavigate, goto } from '$app/navigation';
	import { tick } from 'svelte';
	import Marked from './docs/marked.svelte';
	import Icon from './icon.svelte';

	let {
		themes,
		pick,
		chosen,
	}: {
		themes: readonly SiteTheme[];
		pick: (slug: string) => void;
		chosen: string;
	} = $props();

	let dialog: HTMLDialogElement;
	let field: HTMLInputElement;
	let query = $state('');
	let active = $state(0);
	let status = $state('');

	const actions = $derived(
		palette_actions(package_manager.current, themes),
	);

	const items = $derived(
		palette_results(actions, sections.all, query),
	);

	const selected = $derived(Math.min(active, items.length - 1));

	const icons = {
		doc: 'book',
		demo: 'play',
		copy: 'copy',
	} as const;

	beforeNavigate(() => dialog.close());

	export function show() {
		query = '';
		active = 0;
		status = '';
		dialog.showModal();
		field.focus();
		void sections.load();
	}

	async function choose(index: number) {
		const item = items[index];

		if (!item) return;

		if (item.kind === 'copy') {
			try {
				await navigator.clipboard.writeText(item.command);
				status = `${chrome_copy.copy.done}: ${item.command}`;
			} catch {
				status = `${chrome_copy.copy.failed}: ${item.command}`;
			}

			return;
		}

		dialog.close();

		if (item.kind === 'theme') pick(item.theme.slug);
		else void goto(item.href);
	}

	async function keys(event: KeyboardEvent) {
		if (event.isComposing) return;

		if (event.key === 'Enter') {
			event.preventDefault();
			void choose(selected);

			return;
		}

		if (
			!items.length ||
			!['ArrowUp', 'ArrowDown'].includes(event.key)
		)
			return;
		event.preventDefault();
		const delta = event.key === 'ArrowUp' ? -1 : 1;

		active = (selected + delta + items.length) % items.length;
		await tick();
		dialog
			.querySelector('[aria-selected="true"]')
			?.scrollIntoView({ block: 'nearest' });
	}

	function shortcut(event: KeyboardEvent) {
		if (
			event.defaultPrevented ||
			event.isComposing ||
			event.altKey ||
			event.shiftKey ||
			!(event.ctrlKey || event.metaKey) ||
			event.key.toLowerCase() !== 'k'
		)
			return;

		event.preventDefault();

		if (dialog.open) dialog.close();
		else show();
	}
</script>

<svelte:window onkeydown={shortcut} />

<dialog
	bind:this={dialog}
	aria-label="Command palette"
	closedby="any"
	onclose={() => {
		dialog.querySelector('ul')?.scrollTo(0, 0);
	}}
>
	<div class="input">
		<Icon name="search" size={22} />
		<input
			bind:this={field}
			role="combobox"
			aria-label="Search docs and commands"
			aria-expanded="true"
			aria-controls="palette-options"
			aria-autocomplete="list"
			aria-activedescendant={selected >= 0
				? `option-${selected}`
				: undefined}
			placeholder="Docs and commands"
			type="text"
			autocomplete="off"
			spellcheck="false"
			value={query}
			oninput={(event) => {
				query = event.currentTarget.value;
				active = 0;
				status = '';
				dialog.querySelector('ul')?.scrollTo(0, 0);
			}}
			onkeydown={keys}
		/>
		<button
			type="button"
			onclick={() => dialog.close()}
			aria-label="Close command palette">Esc</button
		>
	</div>
	<ul role="listbox" aria-label="Results" id="palette-options">
		{#each items as item, index (`${item.kind}-${item.label}-${item.detail}`)}
			<li
				id="option-{index}"
				role="option"
				aria-selected={selected === index}
				tabindex="-1"
				onpointerdown={(event) => {
					if (event.pointerType === 'mouse') event.preventDefault();
				}}
				onpointermove={(event) => {
					if (event.pointerType === 'mouse') active = index;
				}}
				onclick={() => choose(index)}
				onkeydown={keys}
			>
				{#if item.kind === 'theme'}
					<span
						class="sample"
						style:background={item.theme.background}
						style:color={item.theme.accent}
					>
						{#if chosen === item.theme.slug}<Icon
								name="check"
								size={14}
							/>{/if}
					</span>
				{:else if item.kind === 'page'}
					<Icon name={item.icon} />
				{:else}
					<Icon name={icons[item.kind]} />
				{/if}
				<span class="label"><Marked text={item.label} {query} /></span
				>
				<small>{item.detail}</small>
			</li>
		{/each}
	</ul>
	<div role="status">
		{#if status}{status}
		{:else if sections.progress === 'loading'}{docs_copy.search
				.loading}
		{:else if sections.progress === 'failed'}{docs_copy.search.failed}
		{:else if !items.length}No matching pages or commands.
		{:else}<span class="keys"
				>Use arrow keys to navigate and Enter to select.</span
			><span class="touch">Select a page or command.</span>{/if}
	</div>
	{#if query.trim()}
		<a href={search_href(query)}>View full search results</a>
	{/if}
</dialog>

<style>
	dialog {
		position: fixed;
		inset: min(14dvh, 7rem) 0 auto;
		margin: 0 auto;
		width: min(40rem, 94vw);
		max-height: 80dvh;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 1rem;
		background: var(--bg);
		color: var(--text);
		box-shadow: 0 1.5rem 5rem #0005;
		font: 1rem/1.5 var(--font-text);
		white-space: normal;
	}
	dialog[open] {
		display: flex;
		flex-direction: column;
	}
	dialog::backdrop {
		background: #050312a8;
		backdrop-filter: blur(5px);
	}
	.input,
	li {
		display: flex;
		align-items: center;
		gap: 0.875rem;
	}
	.input {
		padding: 0.875rem 1.25rem;
		color: var(--link);
		border-bottom: 1px solid var(--hairline);
	}
	input {
		min-width: 0;
		flex: 1;
		padding: 0.375rem 0;
		background: transparent;
		border: none;
		color: var(--text);
		font: inherit;
		outline: none;
	}
	input::placeholder {
		color: var(--secondary);
	}
	button,
	small,
	[role='status'],
	a {
		font: 0.8125rem/1.5 var(--font-mono);
	}
	button {
		border: 1px solid var(--hairline);
		color: var(--text);
		background: var(--surface);
		border-radius: 0.5rem;
		padding: 0.25rem 0.5rem;
		cursor: pointer;
	}
	ul {
		list-style: none;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		max-height: min(26rem, 53dvh);
		padding: 0.5rem;
	}
	ul:empty {
		display: none;
	}
	li {
		padding: 0.625rem 0.75rem;
		color: var(--secondary);
		cursor: pointer;
		border-radius: 0.625rem;
	}
	li[aria-selected='true'] {
		background: var(--surface);
		color: var(--link);
		box-shadow: inset 3px 0 var(--accent);
	}
	.sample {
		display: grid;
		place-items: center;
		flex: none;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 2px solid currentColor;
	}
	.label {
		color: var(--text);
		overflow-wrap: anywhere;
		font-weight: 500;
	}
	small {
		max-width: 46%;
		margin-left: auto;
		text-align: right;
		color: var(--secondary);
	}
	[role='status'] {
		padding: 0.75rem 1.25rem;
		color: var(--secondary);
		border-top: 1px solid var(--hairline);
	}
	a {
		padding: 0 1.25rem 0.75rem;
	}
	.touch {
		display: none;
	}
	@media (pointer: coarse) {
		.keys {
			display: none;
		}
		.touch {
			display: inline;
		}
	}
	@media (max-width: 36rem) {
		dialog {
			top: 1rem;
			max-height: calc(100dvh - 2rem);
		}
		.input {
			gap: 0.5rem;
			padding: 0.75rem;
		}
		li {
			display: grid;
			gap: 0 0.75rem;
			grid-template-columns: auto 1fr;
		}
		small {
			text-align: left;
			max-width: 100%;
			grid-column: 2;
			margin: 0;
		}
	}
</style>
