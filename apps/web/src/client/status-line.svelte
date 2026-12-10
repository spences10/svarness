<script lang="ts">
	import type { ContextMeter, Mode } from '@svarness/core';
	import {
		approvals_label,
		brand_text,
		meter_text,
		mode_label,
	} from '@svarness/view';

	// The page header, as the terminal's: the name, the edit mode and the
	// context meter. What the app is doing sits on the composer's border,
	// and its keys under it, as in the terminal.
	let {
		mode,
		error,
		notice,
		connected,
		route,
		meter = null,
		model = '',
	}: {
		mode: Mode;
		error: string | null;
		notice: string;
		connected: boolean;
		route:
			| 'chat'
			| 'usage'
			| 'trace'
			| 'observability'
			| 'approvals'
			| 'history';
		// How full the context was at the last request.
		meter?: ContextMeter | null;
		// The chosen model, as the terminal's header names it.
		model?: string;
	} = $props();
</script>

<header class="status">
	<strong class="brand">{brand_text}</strong>
	<span class="mode" class:ask={mode !== 'auto'}
		>{mode_label(mode === 'auto')}</span
	>
	{#if !connected}<span class="danger">Disconnected</span>{/if}
	<span class="spacer"></span>
	{#if meter}<a
			class="meter"
			class:warning={meter.warn}
			href="#/usage"
			title="Context used at the last request, against the model's window. Usage shows what fills it."
			>{meter_text(meter)}</a
		>{/if}
	{#if notice}<span class="warning" role="status">{notice}</span>{/if}
	{#if error}<span class="danger" role="alert">{error}</span>{/if}
	{#if model}<span class="model">{model}</span>{/if}
	{#if route !== 'approvals'}<a
			href="#/settings/approvals"
			aria-keyshortcuts="F2">{approvals_label} (F2)</a
		>{/if}
	{#if route !== 'chat'}<a href="#/">Chat</a>{/if}
	{#if route !== 'usage'}<a href="#/usage">Usage</a>{/if}
	{#if route !== 'history'}<a href="#/history">History</a>{/if}
	{#if route !== 'trace'}<a href="#/session">Trace</a>{/if}
</header>
