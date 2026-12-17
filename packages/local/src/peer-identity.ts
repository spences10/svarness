import { peer_text_limit } from '@svarness/domain';
import * as v from 'valibot';
import { has_control } from './file-checks.ts';

const peer_id = v.pipe(v.string(), v.uuid());

export const peer_identity = v.strictObject({
	id: peer_id,
	name: v.pipe(v.string(), v.maxLength(200)),
	workspace: v.pipe(v.string(), v.minLength(1), v.maxLength(4096)),
});

export const peer_letter = v.strictObject({
	from: peer_identity,
	to: peer_id,
	text: v.pipe(
		v.string(),
		v.minLength(1),
		v.maxLength(peer_text_limit),
		v.check((s) => !has_control(s, true)),
	),
});
