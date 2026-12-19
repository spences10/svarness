import { join } from 'node:path';
import type { HarnessApi } from 'svarness';
import * as v from 'valibot';

const json_object = v.custom<Record<string, unknown>>(
	(value) =>
		value !== null &&
		typeof value === 'object' &&
		!Array.isArray(value),
);

const choice_schema = v.object({
	endpoint: v.optional(v.string()),
	model: v.optional(v.string()),
	key: v.optional(v.string()),
});

const file_schema = v.pipe(
	v.string(),
	v.parseJson(),
	json_object,
	v.looseObject({
		enabled: v.fallback(v.boolean(), false),
		provider: v.fallback(v.optional(v.string()), undefined),
		providers: v.optional(json_object, () => ({})),
	}),
);

export type TalkFile = v.InferOutput<typeof file_schema>;

export function talk_file(
	config_dir: string,
	helpers: Pick<HarnessApi['helpers'], 'private_file'>,
) {
	return helpers.private_file(join(config_dir, 'talk.json'), {
		redact: [['providers', '*', 'key']],
	});
}

export function parse_talk_file(json: string): TalkFile {
	const parsed = v.safeParse(file_schema, json);

	if (!parsed.success) throw new Error('Invalid talk.json.');

	return parsed.output;
}

// Validate one provider at a time, leaving other entries intact on disk.
export function stored_choice(file: TalkFile, id: string) {
	const choice = file.providers[id];

	if (v.is(json_object, choice) && v.is(choice_schema, choice))
		return choice;
}

export function forget_keys(file: TalkFile) {
	let had = false;

	for (const choice of Object.values(file.providers)) {
		if (!v.is(json_object, choice)) continue;
		had ||= !!choice.key;
		delete choice.key;
	}

	return had;
}
