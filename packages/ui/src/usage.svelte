<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import {
		scope_label,
		usage_unavailable,
		usage_totals_text,
		type ThemeColors,
	} from '@svarness/view';
	import { directive_data, type UsageData } from './data.ts';
	import { get_primitives } from './primitives.ts';

	let { args, theme }: { args: DirectiveArgs; theme: ThemeColors } =
		$props();

	const { Text, Span } = get_primitives();

	const data = directive_data();

	const scope = $derived(
		args.scope === 'workspace' ? 'workspace' : 'session',
	);

	const is_promise = (
		value: UsageData | Promise<UsageData> | undefined,
	): value is Promise<UsageData> =>
		!!value &&
		typeof (value as Promise<UsageData>).then === 'function';

	// Reading the revision makes this re-read when a turn finishes.
	const result = $derived.by(() => {
		data.revision?.();

		try {
			return data.usage?.(scope);
		} catch {
			return undefined;
		}
	});

	// A promise settles later; the last value stays until the next arrives.
	let late = $state<UsageData>();
	let failed = $state(false);

	$effect(() => {
		const pending = result;

		if (!is_promise(pending)) return;
		pending.then(
			(value) => {
				late = value;
				failed = false;
			},
			() => (failed = true),
		);
	});

	const usage = $derived(is_promise(result) ? late : result);

	const unavailable = $derived(
		is_promise(result) ? failed && !late : !result,
	);
</script>

{#if usage}
	<Text fg={theme.text}
		><Span fg={theme.muted}>{scope_label(scope)} ·</Span>
		{usage_totals_text(usage.totals)}</Text
	>
{:else}
	<Text
		fg={theme.muted}
		content={unavailable ? usage_unavailable : 'Loading usage…'}
	/>
{/if}
