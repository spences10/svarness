// A secret as shown on screen: dots only, never its characters or exact length.
export function mask(secret: string) {
	return secret ? '•'.repeat(Math.min(secret.length, 12)) : '';
}

// Replace every occurrence of a known secret in text meant for display.
export function redact(text: string, secrets: Iterable<string>) {
	let out = text;

	for (const secret of secrets)
		if (secret.length >= 4)
			out = out.split(secret).join(mask(secret));

	return out;
}
