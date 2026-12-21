<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import Icon from '#lib/components/icon.svelte';
	import PackageManagerPicker from '#lib/components/landing/package-manager-picker.svelte';
	import SelectionPicker from '#lib/components/selection-picker.svelte';
	import Seo from '#lib/components/seo.svelte';
	import { doc_path } from '#lib/docs/links.ts';
	import {
		chrome_copy,
		install_prompt,
		launch_command,
	} from '#lib/messaging.ts';
	import { package_manager } from '#lib/package-manager.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const methods = [
		{ id: 'chat', label: 'Ask in chat' },
		{ id: 'terminal', label: 'Terminal' },
	] as const;

	let method = $state<(typeof methods)[number]['id']>('chat');
	const terminal = $derived(method === 'terminal');
	let project = $state(false);

	function installation(
		item: PageProps['data']['extensions'][number],
	) {
		if (!terminal) return install_prompt(item, project);

		const scope = project ? ' --project' : '';

		return item.packages
			.map((name) =>
				launch_command(
					package_manager.current,
					`install npm:${name}${scope}`,
				),
			)
			.join('\n');
	}
</script>

<Seo
	title={chrome_copy.extensions}
	path="/extensions"
	description="Browse official svarness extensions, copy an install command or ask in chat. Find community packages and learn to write your own."
/>

<main class="mx-auto max-w-page px-gutter py-[clamp(2rem,5vw,4rem)]">
	<header
		class="grid gap-6 border-b pb-8 lg:grid-cols-2 lg:items-center lg:gap-12"
	>
		<div>
			<h1
				class="font-mono text-[clamp(2rem,5vw,3.5rem)] leading-tight font-bold tracking-tight text-heading"
			>
				{chrome_copy.extensions}
			</h1>
			<p class="mt-3 max-w-[50ch] text-lg">
				Choose what to add to svarness. Copy a request into a live
				chat or run the command in your terminal.
			</p>
			<nav
				class="mt-5 flex flex-wrap gap-x-5 gap-y-2 font-mono text-sm"
				aria-label="Extension types"
			>
				<a href="#official">Official</a><a href="#community">
					Community
				</a><a href="#custom">Custom</a>
			</nav>
		</div>
		<div class="border-l-2 border-primary pl-5">
			<h2 class="font-mono font-bold">After installation</h2>
			<p class="mt-2 text-secondary-foreground">
				Run <code>/reload</code> in your session, then
				<code>/extensions</code>
				to see what loaded. Turn packages on or off in
				<a href={doc_path('settings') + '#extensions'}>
					F2 <Icon name="arrow-right" size={16} /> Extensions
				</a>.
			</p>
		</div>
	</header>

	<section
		id="official"
		aria-labelledby="official-title"
		class="py-9"
	>
		<h2
			id="official-title"
			class="font-mono text-2xl font-bold text-heading"
		>
			Official extensions
		</h2>
		<p class="mt-2 text-secondary-foreground">
			Maintained by the svarness team. None are installed with the
			CLI. <a href={doc_path('official-extensions')}>
				Choose an extension
			</a>
			or
			<a href={doc_path('installing-extensions')}>
				manage installed packages
			</a>.
		</p>
		<div class="my-5 flex flex-wrap items-center gap-x-5 gap-y-3">
			<SelectionPicker
				name="install-method"
				legend="Install method"
				options={methods}
				value={method}
				choose={(id) => (method = id)}
			/>
			{#if terminal}<PackageManagerPicker />{/if}
			<label
				class="flex cursor-pointer items-center gap-2 font-mono text-sm"
			>
				<input
					class="size-4 accent-primary"
					type="checkbox"
					bind:checked={project}
				/>This project only
			</label>
		</div>
		<p class="mb-5 text-sm text-secondary-foreground">
			{#if project}Project extensions load only in a <a
					href={doc_path('trust')}
				>
					trusted workspace
				</a>.{:else}Personal extensions load in every workspace.{/if}
		</p>
		<div class="grid gap-5 md:grid-cols-2">
			{#each data.extensions as item (item.name)}
				{const value = $derived(installation(item))}
				<article
					class="flex min-w-0 flex-col rounded-lg border bg-card/40 p-5 sm:p-6"
				>
					<div
						class="flex flex-wrap items-baseline justify-between gap-2"
					>
						<h3 class="font-mono text-xl font-semibold text-heading">
							{item.name}
						</h3>
						<a
							class="font-mono text-sm"
							href={item.href}
							aria-label={`${item.name} guide`}
						>
							Guide <Icon name="next" size={14} />
						</a>
					</div>
					<p
						class="mt-2 flex flex-wrap gap-x-3 font-mono text-[0.8125rem]"
					>
						{#each item.packages as pkg, i (pkg)}
							<span>
								{i ? 'Also install ' : ''}<a
									class="text-secondary-foreground hover:text-link"
									href={`https://www.npmjs.com/package/${pkg}`}
								>
									{pkg}
									<Icon name="external" size={13} />
								</a>
							</span>
						{/each}
					</p>
					<p class="my-5 flex-1">
						{#each item.next.split('`') as part, i (i)}{#if i % 2}<code
									class="text-code"
								>
									{part}
								</code>{:else}{part}{/if}{/each}
					</p>
					<div
						class="flex items-center gap-1 rounded-lg border bg-background py-2 pr-1 pl-3 font-mono text-sm"
					>
						<span
							class="min-w-0 flex-1 whitespace-pre-wrap wrap-anywhere"
						>
							{value}
						</span>
						<CopyButton
							{value}
							label={`Copy ${item.name} ${terminal ? 'install command' : 'chat request'}`}
						/>
					</div>
				</article>
			{/each}
		</div>
	</section>

	<div class="grid gap-8 border-t pt-8 md:grid-cols-2">
		<section id="community">
			<h2 class="font-mono text-xl font-bold text-heading">
				Community extensions
			</h2>
			<p class="my-3 max-w-[55ch]">
				Other developers can publish packages on npm. Check the
				publisher and review the code first. Extensions run with your
				permissions.
			</p>
			<div class="flex flex-wrap gap-x-5 gap-y-2">
				<a
					href="https://www.npmjs.com/search?q=keywords%3Asvarness-extension"
				>
					Search npm <Icon name="external" size={14} />
				</a>
				<a
					href={doc_path('installing-extensions') +
						'#install-an-npm-extension'}
				>
					Install a package
				</a>
			</div>
		</section>
		<section id="custom">
			<h2 class="font-mono text-xl font-bold text-heading">
				Custom extensions
			</h2>
			<p class="my-3 max-w-[55ch]">
				Write one for yourself or your team, or ask svarness to make
				it. Try “Add a personal /review command that walks me through
				my uncommitted changes.”
			</p>
			<div class="flex flex-wrap gap-x-5 gap-y-2">
				<a href={doc_path('custom-extensions')}>Write an extension</a>
				<a href={doc_path('extension-examples')}>See examples</a>
			</div>
		</section>
	</div>
</main>
