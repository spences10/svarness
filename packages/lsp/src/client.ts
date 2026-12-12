// A language-server client over stdio: JSON-RPC with Content-Length framing,
// document versions, and diagnostics pushed or pulled.
import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { JsonObject } from '@svarness/core';
import * as v from 'valibot';
import {
	hover_schema,
	initialize_schema,
	locations_schema,
	frame_schema,
	publish_schema,
	pull_schema,
	symbols_schema,
	type Diagnostic,
	type DocumentSymbol,
	type Hover,
	type Location,
	type Message,
	type Position,
} from './protocol.ts';

export type ClientOptions = {
	command: string;
	args: readonly string[];
	root_uri: string;
	language_id: (uri: string) => string;
	env?: NodeJS.ProcessEnv;
	request_timeout_ms?: number;
};

// What the manager and tools need from a client; tests give a fake.
export type LspClientLike = {
	start(): Promise<void>;
	stop(): Promise<void>;
	open(uri: string, text: string): void;
	hover(uri: string, at: Position): Promise<Hover | null>;
	definition(uri: string, at: Position): Promise<Location[]>;
	references(
		uri: string,
		at: Position,
		include_declaration: boolean,
	): Promise<Location[]>;
	document_symbols(uri: string): Promise<DocumentSymbol[]>;
	// Null: nothing arrived for the current text in time. That is not a pass.
	diagnostics(
		uri: string,
		timeout_ms: number,
	): Promise<Diagnostic[] | null>;
};

// The server could not be started; `code` is the spawn error code.
export class StartError extends Error {
	code?: string;

	constructor(message: string, code?: string) {
		super(message);
		this.name = 'StartError';
		this.code = code;
	}
}

class RequestTimeout extends Error {}

type Pending = {
	settle: (message: Message) => void;
	reject: (error: Error) => void;
	timer: NodeJS.Timeout;
};

type OpenDocument = { version: number; text: string };

const encode = (message: Message) => {
	const body = Buffer.from(
		JSON.stringify({ jsonrpc: '2.0', ...message }),
		'utf8',
	);

	return Buffer.concat([
		Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'),
		body,
	]);
};

export class LspClient implements LspClientLike {
	readonly #options: ClientOptions;
	#proc: ChildProcess | null = null;
	#next_id = 1;
	#pending = new Map<number, Pending>();
	#buffer = Buffer.alloc(0);
	#ready = false;
	#pull = false;
	// Versions only go up, also across a close and reopen.
	#version = 0;
	#documents = new Map<string, OpenDocument>();
	#diagnostics = new Map<string, Diagnostic[]>();
	readonly #events = new EventEmitter();

	constructor(options: ClientOptions) {
		this.#options = options;
	}

	async start() {
		const { command, args, env } = this.#options;

		const proc = spawn(command, [...args], {
			stdio: ['pipe', 'pipe', 'pipe'],
			env,
		});

		this.#proc = proc;

		const failed = new Promise<never>((_, reject) => {
			proc.once('error', (error: NodeJS.ErrnoException) =>
				reject(
					new StartError(`Failed to spawn ${command}`, error.code),
				),
			);
			proc.once('close', () => {
				if (!this.#ready)
					reject(
						new StartError(`${command} closed before it was ready`),
					);
			});
		});

		const spawned = new Promise<void>((resolve) =>
			proc.once('spawn', resolve),
		);

		failed.catch(() => {});
		proc.once('close', () => this.#closed());
		proc.stdin?.on('error', () => {});
		// Servers are chatty on stderr; it is not read.
		proc.stderr?.resume();
		proc.stdout?.on('data', (chunk: Buffer) => {
			this.#buffer = Buffer.concat([this.#buffer, chunk]);
			this.#drain();
		});

		try {
			// A command that does not exist fails here, not at the first write.
			await Promise.race([spawned, failed]);

			const { capabilities } = await Promise.race([
				this.#request(
					'initialize',
					this.#initialize_params(),
					initialize_schema,
				),
				failed,
			]);

			this.#pull = capabilities.diagnosticProvider !== undefined;
			this.#send({ method: 'initialized', params: {} });
			this.#ready = true;
		} catch (error) {
			await this.stop();
			throw error;
		}
	}

	#initialize_params() {
		const { root_uri } = this.#options;

		return {
			processId: process.pid,
			rootUri: root_uri,
			workspaceFolders: [{ uri: root_uri, name: 'workspace' }],
			capabilities: {
				textDocument: {
					diagnostic: {},
					publishDiagnostics: { versionSupport: true },
					hover: { contentFormat: ['markdown', 'plaintext'] },
					definition: { linkSupport: false },
					references: {},
					documentSymbol: {
						hierarchicalDocumentSymbolSupport: true,
					},
				},
				workspace: { workspaceFolders: true },
			},
		};
	}

	// Tells the server the text of a document. Unchanged text keeps its
	// version and diagnostics; new text gets a new version and drops them.
	open(uri: string, text: string) {
		const existing = this.#documents.get(uri);

		if (existing?.text === text) return;
		const version = ++this.#version;

		this.#documents.set(uri, { version, text });
		this.#diagnostics.delete(uri);

		if (existing)
			this.#send({
				method: 'textDocument/didChange',
				params: {
					textDocument: { uri, version },
					contentChanges: [{ text }],
				},
			});
		else
			this.#send({
				method: 'textDocument/didOpen',
				params: {
					textDocument: {
						uri,
						languageId: this.#options.language_id(uri),
						version,
						text,
					},
				},
			});
	}

	async hover(uri: string, at: Position) {
		return (await this.#at('hover', uri, at, hover_schema)) ?? null;
	}

	definition(uri: string, at: Position) {
		return this.#at('definition', uri, at, locations_schema);
	}

	async references(
		uri: string,
		at: Position,
		include_declaration: boolean,
	) {
		return this.#request(
			'textDocument/references',
			{
				textDocument: { uri },
				position: at,
				context: { includeDeclaration: include_declaration },
			},
			locations_schema,
		);
	}

	document_symbols(uri: string) {
		return this.#request(
			'textDocument/documentSymbol',
			{ textDocument: { uri } },
			symbols_schema,
		);
	}

	#at<T>(
		method: string,
		uri: string,
		position: Position,
		schema: v.GenericSchema<unknown, T>,
	) {
		return this.#request(
			`textDocument/${method}`,
			{ textDocument: { uri }, position },
			schema,
		);
	}

	// The diagnostics the server gave for the current text of the document.
	// An empty list is a clean result. Null means none arrived by the
	// deadline, or the document changed meanwhile.
	async diagnostics(
		uri: string,
		timeout_ms: number,
	): Promise<Diagnostic[] | null> {
		const document = this.#documents.get(uri);

		if (!document) return null;
		const known = this.#diagnostics.get(uri);

		if (known) return known;

		if (this.#pull) {
			const response = await this.#request(
				'textDocument/diagnostic',
				{ textDocument: { uri } },
				pull_schema,
				timeout_ms,
			).catch((error) => {
				if (error instanceof RequestTimeout) return null;
				throw error;
			});

			const items = response?.items;

			if (!items || this.#documents.get(uri) !== document)
				return null;
			this.#diagnostics.set(uri, items);

			return items;
		}

		return this.#pushed(uri, document, timeout_ms);
	}

	#pushed(uri: string, document: OpenDocument, timeout_ms: number) {
		return new Promise<Diagnostic[] | null>((resolve, reject) => {
			const done = () => {
				clearTimeout(timer);
				this.#events.off('diagnostics', on_push);
				this.#events.off('closed', on_close);
			};

			const settle = () => {
				done();
				resolve(
					this.#documents.get(uri) === document
						? (this.#diagnostics.get(uri) ?? null)
						: null,
				);
			};

			const on_push = (pushed: string) => {
				if (pushed === uri) settle();
			};

			const on_close = () => {
				done();
				reject(new Error('The language server closed.'));
			};

			const timer = setTimeout(settle, timeout_ms);

			this.#events.on('diagnostics', on_push);
			this.#events.on('closed', on_close);
		});
	}

	async stop() {
		if (this.#ready)
			try {
				await this.#request('shutdown', null, v.unknown(), 1000);
				this.#send({ method: 'exit' });
			} catch {
				// The server may already be gone.
			}

		this.#proc?.kill();
		this.#closed();
	}

	#closed() {
		for (const pending of this.#pending.values()) {
			clearTimeout(pending.timer);
			pending.reject(new Error('The language server closed.'));
		}

		this.#pending.clear();
		this.#events.emit('closed');
		this.#documents.clear();
		this.#diagnostics.clear();
		this.#ready = false;
		this.#proc = null;
	}

	#request<T>(
		method: string,
		params: JsonObject | null,
		schema: v.GenericSchema<unknown, T>,
		timeout_ms?: number,
	) {
		return new Promise<T>((resolve, reject) => {
			const id = this.#next_id++;

			const timer = setTimeout(
				() => {
					this.#pending.delete(id);
					reject(
						new RequestTimeout(`LSP request ${method} timed out.`),
					);
				},
				timeout_ms ?? this.#options.request_timeout_ms ?? 30_000,
			);

			this.#pending.set(id, {
				settle: ({ error, result }) => {
					const parsed = v.safeParse(schema, result);

					if (error)
						reject(
							new Error(`LSP error ${error.code}: ${error.message}`),
						);
					else if (parsed.success) resolve(parsed.output);
					else
						reject(
							new Error(
								`${method}: unexpected answer. ${v.summarize(parsed.issues)}`,
							),
						);
				},
				reject,
				timer,
			});

			try {
				this.#send({ id, method, params });
			} catch (error) {
				clearTimeout(timer);
				this.#pending.delete(id);
				reject(error);
			}
		});
	}

	#send(message: Message) {
		if (!this.#proc?.stdin?.writable)
			throw new Error('The language server is not running.');
		this.#proc.stdin.write(encode(message));
	}

	#drain() {
		for (;;) {
			const end = this.#buffer.indexOf('\r\n\r\n');

			if (end === -1) return;

			const length = /Content-Length:\s*(\d+)/i.exec(
				this.#buffer.subarray(0, end).toString('ascii'),
			)?.[1];

			if (!length) {
				this.#buffer = this.#buffer.subarray(end + 4);
				continue;
			}

			const start = end + 4;
			const stop = start + Number(length);

			if (this.#buffer.length < stop) return;

			const body = this.#buffer
				.subarray(start, stop)
				.toString('utf8');

			this.#buffer = this.#buffer.subarray(stop);

			// A message that is not JSON-RPC is dropped.
			const message = v.safeParse(frame_schema, body);

			if (message.success) this.#handle(message.output);
		}
	}

	#handle(message: Message) {
		const id = message.id == null ? NaN : Number(message.id);
		const pending = this.#pending.get(id);

		if (pending) {
			this.#pending.delete(id);
			clearTimeout(pending.timer);

			pending.settle(message);

			return;
		}

		if (message.method === 'textDocument/publishDiagnostics')
			return this.#published(
				v.safeParse(publish_schema, message.params),
			);

		// Answer requests from the server that are not implemented, so it
		// does not wait.
		if (message.method && message.id != null)
			this.#send({ id: message.id, result: null });
	}

	#published(parsed: v.SafeParseResult<typeof publish_schema>) {
		if (!parsed.success) return;
		const { uri, version, diagnostics } = parsed.output;
		const document = this.#documents.get(uri);

		// Diagnostics for a closed document or an earlier version are stale.
		if (
			!document ||
			(version != null && version !== document.version)
		)
			return;
		this.#diagnostics.set(uri, diagnostics);
		this.#events.emit('diagnostics', uri);
	}
}
