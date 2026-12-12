export const error_text = (cause: unknown) =>
	cause instanceof Error ? cause.message : String(cause);
