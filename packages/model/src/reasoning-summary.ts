type Body = { reasoning?: { summary?: string } };

type Env = Record<string, string | undefined>;

const summaries = new Set(['auto', 'concise', 'detailed']);

// pi-ai's OpenAI Responses and Codex providers already send
// `reasoning.summary: "auto"`, which is the value that streamed Codex
// summaries before. svarness leaves it alone unless
// SVARNESS_REASONING_SUMMARY is `auto`, `concise` or `detailed`.
// SVARNESS_DEBUG_PAYLOAD=1 prints the outgoing `reasoning` field to stderr.
export function request_reasoning_summary(
	payload: unknown,
	env: Env = process.env,
	log: (line: string) => void = (line) => console.error(line),
) {
	// SAFETY: pi-ai passes the provider's JSON request body; a missing or
	// empty `reasoning` falls through to the early return.
	const body = payload as Body | null | undefined;
	const wanted = env.SVARNESS_REASONING_SUMMARY?.trim().toLowerCase();

	const next =
		body?.reasoning && wanted && summaries.has(wanted)
			? { ...body, reasoning: { ...body.reasoning, summary: wanted } }
			: undefined;

	if (env.SVARNESS_DEBUG_PAYLOAD)
		log(
			`svarness payload reasoning: ${JSON.stringify((next ?? body)?.reasoning)}`,
		);

	return next;
}
