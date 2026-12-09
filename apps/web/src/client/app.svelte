<script lang="ts">
	import { set_directive_data, ticker } from '@svarness/ui';
	import {
		messaging_ended_agent_text,
		pinned_widgets_text,
		review_open_agent_text,
		status_words,
		tab_state,
		tab_title,
		viewing_agent_text,
	} from '@svarness/view';
	import { onMount } from 'svelte';
	import AgentsPanel from './agents-panel.svelte';
	import AgentHistory from './agent-history.svelte';
	import Approvals from './approvals.svelte';
	import { is_image_file, rejected_message } from './attach';
	import BranchReview from './branch-review.svelte';
	import CommandReview from './command-review.svelte';
	import Composer from './composer.svelte';
	import { set_app } from './context';
	import WidgetBox from './directives/widget-box.svelte';
	import { agent_nav } from './extensions';
	import ObservabilityPage from './observability/page.svelte';
	import { is_observability_hash } from './observability/report';
	import QueueList from './queue-list.svelte';
	import Review from './review.svelte';
	import StatusLine from './status-line.svelte';
	import { Session } from './store.svelte';
	import { apply_theme } from './theme';
	import { parse_trace_route } from './trace/model';
	import TracePage from './trace/page.svelte';
	import Transcript from './transcript.svelte';
	import UsagePage from './usage-page.svelte';

	const session = new Session();

	set_app({
		now: () => session.now,
		usage: (scope) => session.usage(scope),
		context: () => session.context(),
		revision: () => session.revision,
		trace: (id) => session.trace(id),
		trace_span: (id, span) => session.trace_span(id, span),
		pulse: () => session.messages,
		theme: () => session.theme,
		pin: (id) => void session.act({ action: 'pin', id }),
	});

	set_directive_data({
		usage: (scope) => session.usage(scope),
		revision: () => session.revision,
	});

	// The agents panel's keys act through the same actions the rows do.
	agent_nav.bind({
		rows: () => session.agents,
		viewing: () => session.viewing,
		open: (name) => void session.act({ action: 'agent_view', name }),
		stop: (name) => void session.act({ action: 'agent_stop', name }),
		hide: (id) => void session.act({ action: 'agent_hide', id }),
		back: () => void session.act({ action: 'agent_view' }),
	});

	// A finished agent's row may be gone from the panel; its view stays.
	const viewing_row = $derived(
		session.agents.find(
			(a) => (a.saved_id ?? a.name) === session.viewing,
		),
	);

	const viewing_status = $derived(viewing_row?.status ?? 'finished');

	const branch_keys = new Map<string, 'merge' | 'keep' | 'discard'>([
		['y', 'merge'],
		['k', 'keep'],
		['d', 'discard'],
	]);

	// O opens the agent a waiting review belongs to, outside a text field.
	function review_key(event: KeyboardEvent) {
		if (
			event.key === 'F2' ||
			(route === 'approvals' && event.key === 'Escape')
		) {
			event.preventDefault();
			location.hash =
				route === 'approvals' ? '#/' : '#/settings/approvals';

			return;
		}

		if (route !== 'chat') return;
		const agent = session.review_agent;

		const typing =
			event.target instanceof HTMLElement &&
			!!event.target.closest('textarea, input');

		if (typing || event.ctrlKey || event.metaKey || event.altKey)
			return;
		const branch = session.pending_branch;
		const choice = branch_keys.get(event.key);

		// Y, K and D decide a kept branch, as in the terminal.
		if (branch && choice && !branch.loading && !branch.busy) {
			event.preventDefault();
			void session.act({ action: choice });

			return;
		}

		if (event.key !== 'o' || !agent) return;
		event.preventDefault();
		void session.act({ action: 'agent_view', name: agent });
		composer?.focus();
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
			activity: session.activity,
			round_limit: session.round_limit,
			elapsed_ms:
				session.run_started_at === null
					? undefined
					: session.now - session.run_started_at,
			reviewing: !!(session.pending || session.pending_command),
		}),
	);

	// The queued item being edited goes back in front of this one.
	let before: number | undefined;

	// A widget shows inside its reply until it is pinned here.
	const pinned = $derived(session.widgets.filter((w) => w.pinned));

	// Files dragged over the page: the browser must never navigate to them.
	let composer = $state<Composer>();
	let depth = 0;
	let dropping = $state(false);

	const tab = $derived(
		tab_state(
			busy,
			!!(session.pending || session.pending_command) ||
				!!session.round_limit ||
				!!composer?.waiting_for_user(),
		),
	);

	const tick = $derived(ticker(session.tab_title?.speed_ms ?? 1000));

	// The browser tab's title, as the terminal sets its tab's.
	const title = $derived(
		session.tab_title
			? tab_title({
					state: tab,
					// Read only while working, so the interval stops when idle.
					tick: tab === 'working' ? tick() : 0,
					spinner: session.tab_title.spinner,
					name: session.session_name,
					project: session.tab_title.project,
				})
			: 'svarness',
	);

	const has_files = (event: DragEvent) =>
		event.dataTransfer?.types.includes('Files') ?? false;

	function drag_over(event: DragEvent) {
		if (!has_files(event)) return;
		event.preventDefault();

		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
	}

	function drag_enter(event: DragEvent) {
		if (!has_files(event)) return;
		event.preventDefault();
		depth++;
		dropping = true;
	}

	function drag_leave(event: DragEvent) {
		if (!has_files(event)) return;
		depth = Math.max(0, depth - 1);

		if (!depth) dropping = false;
	}

	function drop(event: DragEvent) {
		if (!has_files(event)) return;
		event.preventDefault();
		depth = 0;
		dropping = false;
		const files = [...(event.dataTransfer?.files ?? [])];
		const images = files.filter(is_image_file);

		for (const file of files)
			if (!is_image_file(file))
				session.flash(`${file.name || 'File'}: ${rejected_message}`);

		if (!images.length) return;

		if (composer) void composer.add_files(images);
		else session.flash('Open the chat to attach images.');
	}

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
	onkeydown={review_key}
	onhashchange={() => (hash = location.hash)}
	ondragenter={drag_enter}
	ondragover={drag_over}
	ondragleave={drag_leave}
	ondrop={drop}
	ondragend={() => {
		depth = 0;
		dropping = false;
	}}
/>

<div class="app">
	<StatusLine
		mode={session.mode}
		error={session.error}
		notice={session.notice}
		connected={session.connected}
		{route}
		meter={session.meter}
	/>
	{#if route === 'approvals'}
		<Approvals {session} />
	{:else if route === 'history'}
		{#key hash}<AgentHistory
				query={hash.slice('#/history'.length)}
			/>{/key}
	{:else if route === 'observability'}
		<ObservabilityPage {hash} />
	{:else if route === 'usage'}
		<UsagePage />
	{:else if trace_route}
		<TracePage route={trace_route} />
	{:else}
		<div class="body">
			<main class="column">
				{#if session.viewing}
					<p class="viewing-agent" role="status">
						{viewing_agent_text(
							viewing_row?.name ?? session.viewing,
							viewing_status,
							viewing_row?.ended,
						)}
					</p>
				{/if}
				<Transcript messages={session.messages} {busy} />
				{#if session.peer_notice}
					<p
						role="status"
						style="white-space: pre-wrap; overflow-wrap: anywhere"
					>
						{session.peer_notice}
					</p>
				{/if}
				{#if session.pending}
					<Review
						pending={session.pending}
						label={session.review_label}
						onapprove={(after) =>
							session.act({ action: 'approve', after })}
						onapprove_all={(after) =>
							session.act({ action: 'approve_all', after })}
						ondecline={() => session.act({ action: 'decline' })}
					/>
				{:else if session.pending_branch}
					<BranchReview
						branch={session.pending_branch}
						label={session.review_label}
						onact={(action) => session.act({ action })}
					/>
				{:else if session.pending_command}
					<CommandReview
						run={session.pending_command}
						label={session.review_label}
						onact={(action) => session.act({ action })}
					/>
				{/if}
				{#if session.review_agent}
					<button
						type="button"
						class="open-agent"
						aria-keyshortcuts="o"
						onclick={() =>
							review_key(new KeyboardEvent('keydown', { key: 'o' }))}
						>{review_open_agent_text} {session.review_agent}</button
					>
				{/if}
				<QueueList
					items={session.queue}
					onedit={async (id) => {
						const item = await session.unqueue(id);
						if (!item) return;
						composer?.edit(item.text, item.images);
						before = item.before;
					}}
					onremove={(id) => void session.unqueue(id)}
				/>
				<Composer
					bind:this={composer}
					panel_hint={agent_nav.selected === undefined
						? ''
						: agent_nav.hint}
					busy={busy && !session.viewing}
					{status}
					waiting={!!session.round_limit && !session.viewing}
					suggestion={session.suggestion}
					read_only={viewing_row?.ended
						? messaging_ended_agent_text(viewing_row.name)
						: ''}
					session_name={session.session_name}
					onkey={(action) =>
						action === 'undo' && session.viewing
							? undefined
							: session.act({ action })}
					onsend={(text, images, steer) =>
						session
							.act({
								action: 'send',
								text,
								...(images.length && { images }),
								...(steer && { steer }),
								...(before && { before }),
								...(session.viewing && { agent: session.viewing }),
							})
							.finally(() => (before = undefined))}
					onerror={(message) => session.flash(message)}
				/>
				<AgentsPanel
					rows={session.agents}
					selected={agent_nav.selected}
					viewing={session.viewing}
					onopen={(name) =>
						void session.act({ action: 'agent_view', name })}
				/>
			</main>
			{#if pinned.length}
				<aside class="widgets" aria-label={pinned_widgets_text}>
					{#each pinned as widget (widget.id)}
						<WidgetBox
							{widget}
							onclose={() =>
								session.act({ action: 'unwatch', id: widget.id })}
						/>
					{/each}
				</aside>
			{/if}
		</div>
	{/if}
</div>
{#if dropping}
	<div class="drop-overlay" aria-hidden="true">
		<p>Drop an image to attach it</p>
	</div>
{/if}
