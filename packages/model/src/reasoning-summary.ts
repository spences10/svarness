import * as v from 'valibot';

type Env = Record<string, string | undefined>;

const reasoning_payload = v.object({ reasoning: v.unknown() });
const summaries = new Set(['auto', 'concise', 'detailed']);

export function request_reasoning_summary(
	payload: unknown,
	env: Env = process.env,
	log: (line: string) => void = (line) => console.error(line),
) {
	const body = v.is(reasoning_payload, payload) ? payload : undefined;
	const wanted = env.SVARNESS_REASONING_SUMMARY?.trim().toLowerCase();

	const next =
		body &&
		wanted &&
		summaries.has(wanted) &&
		!Array.isArray(body.reasoning) &&
		v.is(v.object({}), body.reasoning)
			? { ...body, reasoning: { ...body.reasoning, summary: wanted } }
			: undefined;

	if (env.SVARNESS_DEBUG_PAYLOAD)
		log(
			`svarness payload reasoning: ${JSON.stringify((next ?? body)?.reasoning)}`,
		);

	return next;
}
