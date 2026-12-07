// The one interface the talk core uses to reach a speech service. Each
// adapter in ./providers speaks one wire protocol; any service that speaks
// it is reached by changing the endpoint, not by adding code.

// Audio every adapter receives: mono signed 16-bit little-endian PCM.
export const sample_rate = 16_000;

export type Transcript = {
	text: string;
	// False while the service may still revise this phrase.
	final: boolean;
};

// What a user chose for a provider. Empty fields take the provider's defaults.
export type SpeechConfig = {
	endpoint: string;
	model: string;
	// Absent when the service needs none (a local server).
	key?: string;
};

export type SpeechHandlers = {
	transcript(t: Transcript): void;
	// The session has stopped; nothing more will arrive.
	error(message: string): void;
};

export type SpeechSession = {
	send(pcm: Uint8Array<ArrayBuffer>): void;
	// Ends the audio. Resolves once the last transcript has arrived.
	finish(): Promise<void>;
	cancel(): void;
};

export type SpeechProvider = {
	id: string;
	name: string;
	// Interim results while recording, or one result after it ends.
	streams: boolean;
	key: 'required' | 'optional';
	defaults: { endpoint: string; model: string };
	// Environment variables that may hold the key for this endpoint.
	env_keys(endpoint: string): readonly string[];
	open(config: SpeechConfig, on: SpeechHandlers): SpeechSession;
};

// The host audio goes to, for /talk setup and /talk status.
export function destination(endpoint: string) {
	try {
		return new URL(endpoint).host || endpoint;
	} catch {
		return endpoint;
	}
}

// True for loopback endpoints: the audio stays on this machine.
export function is_local(endpoint: string) {
	try {
		const host = new URL(endpoint).hostname;

		return (
			host === 'localhost' ||
			host === '[::1]' ||
			/^127(?:\.\d{1,3}){3}$/.test(host)
		);
	} catch {
		return false;
	}
}
