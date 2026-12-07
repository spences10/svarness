import {
	parse_denylist,
	read_layer,
	type PolicyLayer,
} from '@svarness/local';
import type { SettingsStore } from '@svarness/settings';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

type Store = Pick<SettingsStore, 'getSetting' | 'setSetting'>;

// The Secrets denylist and Outside writes settings that F2 had before the
// policy moved to files: added to the user file once, then cleared. A
// user file that is not valid is left alone, and so are the settings,
// until it is fixed.
export function move_policy_settings(store: Store, file: string) {
	const deny = parse_denylist(store.getSetting('deny') ?? '');
	const outside = store.getSetting('outside_writes');

	if (!deny.length && outside === undefined) return;
	let layer: PolicyLayer;

	try {
		layer = read_layer(file, 'user') ?? {};
	} catch {
		return;
	}

	const before = JSON.stringify(layer);

	if (deny.length) {
		layer.deny = [...new Set([...(layer.deny ?? []), ...deny])];
	}

	if (outside === 'mode' && layer.review_outside === undefined)
		layer.review_outside = false;

	if (JSON.stringify(layer) !== before) {
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, JSON.stringify(layer, null, '\t') + '\n');
	}

	store.setSetting('deny', undefined);
	store.setSetting('outside_writes', undefined);
}
