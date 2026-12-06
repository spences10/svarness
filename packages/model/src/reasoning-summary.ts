type Body = { reasoning?: { summary?: string } };

// OpenAI Responses and Codex return reasoning text only when a summary is
// asked for, and pi-ai's streamSimple drops a summary option (the providers
// default to `auto`, which often sends nothing). Set `detailed` on the
// request body for any payload that carries a `reasoning` object.
export function request_reasoning_summary(payload: unknown) {
	// SAFETY: pi-ai passes the provider's JSON request body; a missing or
	// empty `reasoning` falls through to the early return.
	const body = payload as Body | null | undefined;

	if (!body?.reasoning) return undefined;

	return {
		...body,
		reasoning: { ...body.reasoning, summary: 'detailed' },
	};
}
