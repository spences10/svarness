import { mask } from '@svarness/model/secrets';

// A secret typed or pasted into a panel with no input element, so its
// characters are never drawn: only dots.
export class SecretEntry {
	value = $state('');

	get shown() {
		return mask(this.value);
	}

	// Backspace or a printable character. True when the key was used.
	key(key: {
		name: string;
		ctrl: boolean;
		meta: boolean;
		sequence: string;
	}): boolean {
		if (key.name === 'backspace')
			this.value = this.value.slice(0, -1);
		else if (
			!key.ctrl &&
			!key.meta &&
			key.sequence.length === 1 &&
			key.sequence >= ' '
		)
			this.value += key.sequence;
		else return false;

		return true;
	}

	paste(bytes: Uint8Array) {
		this.value += new TextDecoder().decode(bytes).replace(/\s+/g, '');
	}
}
