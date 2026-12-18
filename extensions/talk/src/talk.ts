import type {
	ExtensionContext,
	ExtensionPrivateFile,
} from 'svarness';
import { mic_level } from './level.ts';
import {
	destination,
	is_local,
	type Audio,
	type SpeechHandlers,
	type SpeechSession,
	type TalkProvider,
} from './provider.ts';
import { talk_providers } from './providers/index.ts';
import { pw_record, type Recorder } from './recorder.ts';
import { parse_talk_file, type TalkFile } from './store.ts';

export type TalkContext = Pick<
	ExtensionContext,
	'audio' | 'composer' | 'set_status' | 'signal'
> & {
	ui: Pick<ExtensionContext['ui'], 'notify' | 'panel'>;
	session?: Pick<NonNullable<ExtensionContext['session']>, 'model'>;
};

export type TalkStatus = ReturnType<Talk['status']>;

type SetupChoice = {
	provider: string;
	endpoint?: string;
	model?: string;
	key?: string;
};

export type Recording = {
	stop(): Promise<void>;
	cancel(): void;
};

const keep = (value: string | undefined, before?: string) =>
	value === undefined ? before : value || undefined;

export class Talk {
	readonly #file: ExtensionPrivateFile;
	#cached?: TalkFile;
	#error?: string;
	readonly #env: Record<string, string | undefined>;
	readonly #providers: readonly TalkProvider[];
	readonly #listeners = new Set<() => void>();
	readonly #recorder: Recorder;

	constructor({
		file,
		env = process.env,
		providers = talk_providers,
		recorder = pw_record,
	}: {
		file: ExtensionPrivateFile;
		env?: Record<string, string | undefined>;
		providers?: readonly TalkProvider[];
		recorder?: Recorder;
	}) {
		this.#file = file;
		this.#env = env;
		this.#providers = providers;
		this.#recorder = recorder;
	}

	get path() {
		return this.#file.path;
	}

	get error() {
		this.#read();

		return this.#error;
	}

	subscribe(update: () => void) {
		this.#listeners.add(update);
		return () => this.#listeners.delete(update);
	}

	providers() {
		const file = this.#read();

		return this.#providers.map((p) => this.#resolve(file, p));
	}

	status() {
		const file = this.#read();
		return this.#resolve(file);
	}

	setup(choice: SetupChoice) {
		const file = this.#read();
		const provider = this.#find(choice.provider);
		if (provider.mode === 'dictation') {
			const before = file.providers[provider.id] ?? {};
			file.providers[provider.id] = {
				endpoint: keep(choice.endpoint, before.endpoint),
				model: keep(choice.model, before.model),
				key: keep(choice.key, before.key),
			};
		}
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

	forget() {
		const file = this.#read();
		const had = Object.values(file.providers).some((p) => p.key);

		for (const p of Object.values(file.providers)) delete p.key;
		file.enabled = false;
		this.#write(file);

		return had;
	}

	listen(on: SpeechHandlers, audio?: Audio): SpeechSession {
		const file = this.#read();
		if (!file.enabled)
			throw new Error('Talk is off. /talk setup or /talk on.');

		const r = this.#resolve(file);
		if (r.mode === 'native') {
			if (!audio) throw new Error(r.unavailable);
			return r.provider.open(audio);
		}

		if (!r.ready)
			throw new Error(
				`Talk needs a ${r.provider.name} key. /talk setup stores one.`,
			);

		const key =
			file.providers[r.provider.id]?.key ||
			(r.key_source ? this.#env[r.key_source] : undefined);
		return r.provider.open(
			{ endpoint: r.endpoint, model: r.model, key },
			on,
		);
	}

	record(
		on: SpeechHandlers & { level?(level: number): void },
		audio?: Audio,
	): Recording {
		const session = this.listen(on, audio);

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

	#read(): TalkFile {
		try {
			this.#cached ??= parse_talk_file(this.#file.read());
			this.#error = undefined;

			return structuredClone(this.#cached);
		} catch (e) {
			this.#error =
				e instanceof Error ? e.message : `Cannot read ${this.path}.`;

			return { enabled: false, providers: {} };
		}
	}

	#write(file: TalkFile) {
		this.#cached = undefined;

		this.#file.write(JSON.stringify(file, null, '\t') + '\n');
		for (const update of this.#listeners) update();
	}

	#find(id: string | undefined) {
		return (
			this.#providers.find((p) => p.id === id) ?? this.#providers[0]
		);
	}

	#resolve(file: TalkFile, candidate?: TalkProvider) {
		const selected = this.#find(file.provider);
		const provider = candidate ?? selected;
		const enabled = file.enabled && selected === provider;
		if (provider.mode === 'native')
			return {
				mode: provider.mode,
				provider,
				enabled,
				ready: enabled,
				unavailable: `${provider.name} needs an idle main chat with a supported model, such as ${provider.example}.`,
			} as const;

		const chosen = file.providers[provider.id] ?? {};
		const endpoint = chosen.endpoint ?? provider.defaults.endpoint;
		const model = chosen.model ?? provider.defaults.model;

		const env_key = provider
			.env_keys(endpoint)
			.find((name) => this.#env[name]);

		const key_source = chosen.key ? 'stored' : env_key;
		const needs_key = provider.key === 'required' && !key_source;

		return {
			mode: provider.mode,
			provider,
			enabled,
			needs_key,
			ready: enabled && !needs_key,
			endpoint,
			model,
			destination: destination(endpoint),
			local: is_local(endpoint),
			key_source,
		} as const;
	}
}
