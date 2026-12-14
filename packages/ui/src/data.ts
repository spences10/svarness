import type { UsageScope } from '@svarness/domain';
import type { ShownTotals } from '@svarness/view';
import { getContext, setContext } from 'svelte';

// Data the shared components read. The app sets it once; components import no
// stores or services.

export type UsageData = { totals: ShownTotals };

export type DirectiveData = {
	// The app's usage totals, now or as a promise. Absent or throwing or
	// rejecting: the usage component says it is not available.
	usage?(scope: UsageScope): UsageData | Promise<UsageData>;
	// Reads something that changes when a turn finishes; a component that
	// reads it re-reads its data then.
	revision?(): unknown;
	// The time in milliseconds; reading it inside an effect re-runs the
	// effect as the clock ticks. Absent: the component keeps its own clock.
	now?(): number;
};

export const directive_data_key = Symbol('directive-data');

export const set_directive_data = (data: DirectiveData) =>
	setContext(directive_data_key, data);

export const directive_data = (): DirectiveData =>
	getContext<DirectiveData | undefined>(directive_data_key) ?? {};
