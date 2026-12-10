import { mask } from '@svarness/model/secrets';

type SecretKey = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	sequence: string;
};

// The secret after a key: Backspace drops the last character, a printable
// character is added. undefined when the key is neither.
export function edit_secret(
	value: string,
	key: SecretKey,
): string | undefined {
	if (key.name === 'backspace') return value.slice(0, -1);

	if (
		!key.ctrl &&
		!key.meta &&
		key.sequence.length === 1 &&
		key.sequence >= ' '
	)
		return value + key.sequence;

	return undefined;
}

// The secret after a paste, with the whitespace left out.
export const paste_secret = (value: string, bytes: Uint8Array) =>
	value + new TextDecoder().decode(bytes).replace(/\s+/g, '');

// A secret typed or pasted into a panel with no input element, so its
// characters are never drawn: only dots.
export class SecretEntry {
	value = $state('');

	get shown() {
		return mask(this.value);
	}

	// Backspace or a printable character. True when the key was used.
	key(key: SecretKey): boolean {
		const next = edit_secret(this.value, key);

		if (next === undefined) return false;

		this.value = next;

		return true;
	}

	paste(bytes: Uint8Array) {
		this.value = paste_secret(this.value, bytes);
	}
}
