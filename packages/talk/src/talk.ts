import { AuthFileError } from '@svarness/model/auth-file';
import {
	destination,
	is_local,
	type SpeechHandlers,
	type SpeechProvider,
	type SpeechSession,
} from './provider.ts';
import { speech_providers } from './providers/index.ts';
import { mic_level } from './level.ts';
import { pw_record, type Recorder } from './recorder.ts';
import {
	read_talk_file,
	talk_path,
	write_talk_file,
	type TalkFile,
} from './store.ts';

// What /talk status and the setup panel show. Never the key itself.
export type TalkStatus = {
	enabled: boolean;
	provider: Pick<SpeechProvider, 'id' | 'name' | 'streams' | 'key'>;
	endpoint: string;
	model: string;
	// Host the audio goes to, and whether that is this machine.
	destination: string;
	local: boolean;
	// 'stored', the environment variable's name, or undefined for none.
	key_source?: string;
	// On, with a key wherever the provider needs one.
	ready: boolean;
};

export type SetupChoice = {
	provider: string;
	endpoint?: string;
	model?: string;
	// undefined keeps the stored key; '' removes it.
	key?: string;
};

export type Dictation = {
	// Ends the recording; resolves once the last transcript arrived.
	stop(): Promise<void>;
	cancel(): void;
};

// undefined keeps what was there; '' clears it.
const keep = (value: string | undefined, before?: string) =>
	value === undefined ? before : value || undefined;

// Voice input's settings, keys and sessions. The speech service is
// whichever adapter the user chose; nothing here knows any one service.
export class Talk {
	readonly path: string;
	#cached?: TalkFile;
	#error?: string;
	readonly #env: Record<string, string | undefined>;
	readonly #providers: readonly SpeechProvider[];
	readonly #recorder: Recorder;

	constructor({
		auth_path,
		env = process.env,
		providers = speech_providers,
		recorder = pw_record,
	}: {
		auth_path: string;
		env?: Record<string, string | undefined>;
		providers?: readonly SpeechProvider[];
		recorder?: Recorder;
	}) {
		this.path = talk_path(auth_path);
		this.#env = env;
		this.#providers = providers;
		this.#recorder = recorder;
	}

	// Why talk.json cannot be used, if it cannot.
	get error() {
		this.#read();

		return this.#error;
	}

	// Every adapter, with what the user chose and where its key comes from.
	providers() {
		const file = this.#read();

		return this.#providers.map((p) => ({
			id: p.id,
			name: p.name,
			streams: p.streams,
			key: p.key,
			defaults: p.defaults,
			chosen: file.providers[p.id] ?? {},
			key_source: this.#resolve(file, p.id).key_source,
		}));
	}

	status(): TalkStatus {
		const file = this.#read();
		const r = this.#resolve(file);
		const { id, name, streams, key } = r.provider;

		return {
			enabled: file.enabled,
			provider: { id, name, streams, key },
			endpoint: r.endpoint,
			model: r.model,
			destination: destination(r.endpoint),
			local: is_local(r.endpoint),
			key_source: r.key_source,
			ready: file.enabled && (!!r.key || key === 'optional'),
		};
	}

	// Chooses a provider, its endpoint, model and key, and turns talk on.
	setup(choice: SetupChoice) {
		const file = this.#read();
		const provider = this.#find(choice.provider);
		const before = file.providers[provider.id] ?? {};

		file.providers[provider.id] = {
			endpoint: keep(choice.endpoint, before.endpoint),
			model: keep(choice.model, before.model),
			key: keep(choice.key, before.key),
		};
		file.provider = provider.id;
		file.enabled = true;
		this.#write(file);

		return this.status();
	}

	enable(on: boolean) {
		const file = this.#read();
		file.enabled = on;
		this.#write(file);

		return this.status();
	}

	// Turns talk off and removes every stored key. False when none was stored.
	forget() {
		const file = this.#read();
		const had = Object.values(file.providers).some((p) => p.key);

		for (const p of Object.values(file.providers)) delete p.key;
		file.enabled = false;
		this.#write(file);

		return had;
	}

	// A session with the chosen provider, for audio recorded elsewhere
	// (the browser twin).
	listen(on: SpeechHandlers): SpeechSession {
		const file = this.#read();
		const r = this.#resolve(file);

		if (!file.enabled)
			throw new Error('Talk is off. /talk setup or /talk on.');

		if (!r.key && r.provider.key === 'required')
			throw new Error(
				`Talk needs a ${r.provider.name} key. /talk setup stores one.`,
			);

		return r.provider.open(
			{ endpoint: r.endpoint, model: r.model, key: r.key },
			on,
		);
	}

	// Records from this machine's microphone into a session. `level` gets
	// each chunk's loudness, 0 to 7, for a meter.
	record(
		on: SpeechHandlers & { level?(level: number): void },
	): Dictation {
		const session = this.listen(on);

		const recording = this.#recorder({
			data(pcm) {
				on.level?.(mic_level(pcm));
				session.send(pcm);
			},
			error(message) {
				session.cancel();
				on.error(message);
			},
		});

		return {
			stop() {
				recording.stop();

				return session.finish();
			},
			cancel() {
				recording.stop();
				session.cancel();
			},
		};
	}

	// The file is read once and after each write; svarness is its only writer.
	#read(): TalkFile {
		try {
			this.#cached ??= read_talk_file(this.path);
			this.#error = undefined;

			return structuredClone(this.#cached);
		} catch (e) {
			this.#error =
				e instanceof AuthFileError
					? e.message
					: `Cannot read ${this.path}.`;

			return { enabled: false, providers: {} };
		}
	}

	#write(file: TalkFile) {
		this.#cached = undefined;

		try {
			write_talk_file(this.path, file);
		} catch (e) {
			throw new Error(
				e instanceof AuthFileError
					? e.message
					: `Cannot write ${this.path}.`,
			);
		}
	}

	#find(id: string | undefined) {
		return (
			this.#providers.find((p) => p.id === id) ?? this.#providers[0]
		);
	}

	#resolve(file: TalkFile, id = file.provider) {
		const provider = this.#find(id);
		const chosen = file.providers[provider.id] ?? {};
		const endpoint = chosen.endpoint ?? provider.defaults.endpoint;
		const model = chosen.model ?? provider.defaults.model;

		const env_key = provider
			.env_keys(endpoint)
			.find((name) => this.#env[name]);

		return {
			provider,
			endpoint,
			model,
			key: chosen.key ?? (env_key ? this.#env[env_key] : undefined),
			key_source: chosen.key ? 'stored' : env_key,
		};
	}
}
