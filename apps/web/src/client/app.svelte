<script lang="ts">
	import {
		set_directive_data,
		set_primitives,
		ticker,
	} from '@svarness/ui';
	import NoticeBox from '@svarness/ui/notice-box.svelte';
	import PinnedColumn from '@svarness/ui/pinned-column.svelte';
	import QueueList from '@svarness/ui/queue-list.svelte';
	import {
		agent_view_hint_text,
		agents_status_text,
		css_code_colors,
		css_theme,
		status_words,
		tab_state,
		tab_title,
	} from '@svarness/view';
	import { onMount } from 'svelte';
	import AgentHistory from './agent-history.svelte';
	import AgentsPanel from './agents-panel.svelte';
	import { is_image_file, rejected_message } from './attach.ts';
	import Composer from './composer.svelte';
	import { set_app } from './context.ts';
	import { PageAgents } from './extensions/index.ts';
	import { FileDrop } from './file-drop.svelte.ts';
	import ObservabilityPage from './observability/page.svelte';
	import { is_observability_hash } from './observability/report.ts';
	import { web_primitives } from './primitives/index.ts';
	import SettingsPage from './settings-page.svelte';
	import StatusLine from './status-line.svelte';
	import { Session } from './store.svelte.ts';
	import { apply_theme } from './theme.ts';
	import { trace_client } from './trace/client.ts';
	import { parse_trace_route } from './trace/model.ts';
	import TracePage from './trace/page.svelte';
	import Transcript from './transcript.svelte';
	import UsagePage from './usage-page.svelte';

	const session = new Session();
	const reduce_motion = $derived(session.reduce_motion === 'on');

	const { reduced_motion } = set_primitives(
		web_primitives(() => reduce_motion),
	);

	set_app({
		now: () => session.now,
		usage: (scope) => session.usage(scope),
		...trace_client,
		revision: () => session.revision,
		pulse: () => [session.messages, session.run_started_at],
		theme: () => session.theme,
		pin: (id) => void session.act({ action: 'pin', id }),
		async resume(id) {
			if (await session.act({ action: 'resume', id }))
				location.hash = '#/';
		},
	});

	set_directive_data({
		usage: (scope) => session.usage(scope),
		revision: () => session.revision,
		now: () => session.now,
	});

	const agents = new PageAgents(session);

	const agent_status = $derived(
		!session.viewing &&
			!agents.picker.active &&
			agents_status_text(session.agents),
	);

	const draft = $derived(agents.draft);

	// A finished agent's row may be gone from the panel; its view stays.
	const viewing_row = $derived(
		session.agents.find(
			(a) => (a.saved_id ?? a.name) === session.viewing,
		),
	);

	// F2 opens the settings page and Escape leaves it.
	function page_key(event: KeyboardEvent) {
		if (route === 'chat' && agents.key(event)) {
			event.preventDefault();

			return;
		}

		if (
			event.key === 'F2' ||
			(route === 'approvals' && event.key === 'Escape')
		) {
			event.preventDefault();
			location.hash =
				route === 'approvals' ? '#/' : '#/settings/approvals';

			return;
		}
	}

	let hash = $state(location.hash);

	const trace_route = $derived(parse_trace_route(hash));

	function route_of(at: string) {
		if (at === '#/settings/approvals') return 'approvals';

		if (at.split('?')[0] === '#/history') return 'history';

		if (is_observability_hash(at)) return 'observability';

		if (at.startsWith('#/usage')) return 'usage';

		return trace_route ? 'trace' : 'chat';
	}

	const route = $derived(route_of(hash));

	const busy = $derived(session.phase !== 'idle');

	// What the app is doing, in the terminal's words (status_words).
	const status = $derived(
		status_words({
			phase: session.phase,
			elapsed_ms:
				session.run_started_at === null
					? undefined
					: session.now - session.run_started_at,
		}),
	);

	// A widget shows inside its reply until it is pinned here.
	const pinned = $derived(session.widgets.filter((w) => w.pinned));

	// Files dragged over the page: the browser must never navigate to them.
	let composer = $state<Composer>();

	const files = new FileDrop((dropped) => {
		const images = dropped.filter(is_image_file);

		for (const file of dropped)
			if (!is_image_file(file))
				session.flash(`${file.name || 'File'}: ${rejected_message}`);

		if (!images.length) return;

		if (composer) void composer.add_files(images);
		else session.flash('Open the chat to attach images.');
	});

	const tab = $derived(
		tab_state(busy, !!composer?.waiting_for_user()),
	);

	const tick = $derived(ticker(session.tab_title?.speed_ms ?? 1000));

	// The browser tab's title, as the terminal sets its tab's.
	const title = $derived(
		session.tab_title
			? tab_title({
					state: tab,
					tick,
					reduced_motion: reduced_motion(),
					spinner: session.tab_title.spinner,
					name: session.session_name,
					project: session.tab_title.project,
				})
			: 'svarness',
	);

	$effect(() => apply_theme(session.theme, document.documentElement));

	onMount(() => {
		// The token only needs to be in the address once.
		history.replaceState(null, '', location.pathname + location.hash);
		session.connect();

		return () => session.close();
	});
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<svelte:window
	onkeydown={page_key}
	onhashchange={() => (hash = location.hash)}
	ondragenter={files.enter}
	ondragover={files.over}
	ondragleave={files.leave}
	ondrop={files.drop}
	ondragend={files.reset}
/>

<div class="app">
	<StatusLine
		error={session.error}
		notice={session.notice}
		connected={session.connected}
		{route}
		meter={session.meter}
		model={session.model}
	/>
	{#if route === 'approvals'}
		<SettingsPage {session} />
	{:else if route === 'history'}
		<AgentHistory />
	{:else if route === 'observability'}
		<ObservabilityPage {hash} />
	{:else if route === 'usage'}
		<UsagePage />
	{:else if trace_route}
		{#key trace_route.session}
			<TracePage
				route={trace_route}
				name={trace_route.session ? '' : session.session_name}
			/>
		{/key}
	{:else}
		<div class="body">
			<main class="column">
				<Transcript
					messages={session.messages}
					peer={session.peer_notice}
					compact={session.activity_display === 'compact'}
					{reduce_motion}
					{busy}
					splash={session.splash}
					theme={session.theme}
				/>
				{#if session.command_notice}
					<NoticeBox
						notice={session.command_notice}
						theme={css_code_colors}
						margin_top={1}
					/>
				{/if}
				<QueueList
					items={session.queue}
					theme={css_theme}
					edit_key=""
					onedit={async (id) => {
						const origin = draft;
						const item = await session.unqueue(id);
						if (!item) return;
						origin.restore(item);
						if (origin === draft) composer?.focus();
					}}
					onremove={(id) => void session.unqueue(id)}
				/>
				<Composer
					bind:this={composer}
					messages={session.messages}
					panel_hint={session.viewing ? agent_view_hint_text : ''}
					agent_name={viewing_row?.name ??
						session.viewing ??
						session.saved_agent_name}
					agent_key={(event) => agents.key(event)}
					{draft}
					commands={session.commands}
					oncommand={(text) => agents.command(text)}
					pick={session.pick}
					onpick={(id) => session.choose(id)}
					onpickclose={() => (session.pick = null)}
					busy={busy && !session.viewing}
					{status}
					suggestion={session.suggestion}
					enter_queues={session.enter_queues}
					session_name={session.session_name}
					onkey={(action) =>
						action === 'undo' && session.viewing
							? undefined
							: session.act({ action })}
					onsend={(text, images, steer) =>
						session.act({
							action: 'send',
							text,
							...(images.length && { images }),
							...(steer && { steer }),
							...(draft.before && { before: draft.before }),
							...(session.viewing && { agent: session.viewing }),
						})}
					onerror={(message) => session.flash(message)}
				>
					{#snippet footer()}
						{#if agent_status}<button
								class="agents-status"
								type="button"
								aria-keyshortcuts="Enter"
								aria-haspopup="dialog"
								onclick={() => void agents.show()}
								>{agent_status}</button
							> ·
						{/if}
					{/snippet}
				</Composer>
				<AgentsPanel
					rows={session.agents}
					{agents}
					focus={() => composer?.focus()}
				/>
			</main>
			{#if pinned.length}
				<div class="widgets">
					<PinnedColumn
						widgets={pinned}
						theme={{
							...css_code_colors,
							styles: session.theme.styles,
						}}
						onclose={(id) => session.act({ action: 'unwatch', id })}
					/>
				</div>
			{/if}
		</div>
	{/if}
</div>
{#if files.dropping}
	<div class="drop-overlay" aria-hidden="true">
		<p>Drop an image to attach it</p>
	</div>
{/if}
