import { secure_auth_file } from '@svarness/model/auth-file';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as v from 'valibot';

// Talk's choices and keys, in talk.json beside the model credentials
// (auth.json, which pi owns). Same rules: directory 0700, file 0600,
// owned by this user and not a symlink.

const choice_schema = v.object({
	endpoint: v.optional(v.string()),
	model: v.optional(v.string()),
	key: v.optional(v.string()),
});

const file_schema = v.object({
	enabled: v.fallback(v.boolean(), false),
	provider: v.fallback(v.optional(v.string()), undefined),
	providers: v.fallback(v.record(v.string(), choice_schema), {}),
});

export type ProviderChoice = v.InferOutput<typeof choice_schema>;

export type TalkFile = v.InferOutput<typeof file_schema>;

const empty = (): TalkFile => ({ enabled: false, providers: {} });

export const talk_path = (auth_path: string) =>
	join(dirname(auth_path), 'talk.json');

// An unreadable file counts as empty; the next write replaces it.
export function parse_talk_file(json: string): TalkFile {
	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), file_schema),
		json,
	);

	return parsed.success ? parsed.output : empty();
}

export function read_talk_file(path: string): TalkFile {
	secure_auth_file(path);

	return parse_talk_file(readFileSync(path, 'utf8'));
}

export function write_talk_file(path: string, file: TalkFile) {
	secure_auth_file(path);
	writeFileSync(path, JSON.stringify(file, null, '\t') + '\n', {
		mode: 0o600,
	});
}

// The speech providers' keys, so the stored event log can mask them. Reads without
// creating or fixing the file; a missing one holds none.
export function talk_keys(auth_path: string): string[] {
	let json: string;

	try {
		json = readFileSync(talk_path(auth_path), 'utf8');
	} catch {
		return [];
	}

	return Object.values(parse_talk_file(json).providers).flatMap(
		(choice) => (choice.key ? [choice.key] : []),
	);
}
