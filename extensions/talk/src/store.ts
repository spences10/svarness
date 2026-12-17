import { join } from 'node:path';
import * as v from 'valibot';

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

export type TalkFile = v.InferOutput<typeof file_schema>;

const empty = (): TalkFile => ({ enabled: false, providers: {} });

export const talk_path = (config_dir: string) =>
	join(config_dir, 'talk.json');

export function parse_talk_file(json: string): TalkFile {
	const parsed = v.safeParse(
		v.pipe(v.string(), v.parseJson(), file_schema),
		json,
	);

	return parsed.success ? parsed.output : empty();
}
