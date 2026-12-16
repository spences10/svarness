export function mask(secret: string) {
	return secret ? '•'.repeat(Math.min(secret.length, 12)) : '';
}

export function redact(text: string, secrets: Iterable<string>) {
	let out = text;

	for (const secret of secrets)
		if (secret.length >= 4)
			out = out.split(secret).join(mask(secret));

	return out;
}
