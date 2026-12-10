// Extensions' parts in the browser twin, under /ext/<id>/. The terminal
// passes them to start_web; the page's own halves are in client/extensions.
import {
	with_ended,
	type AgentsPort,
	type EndedAgent,
} from '@svarness/view';
import type { RawData, WebSocket } from 'ws';
import type { Upgrade } from '../node-http.ts';
import type { Routed } from './index.ts';

// One end of a socket the page opened.
export type ExtensionPeer = {
	send(data: string): void;
	close(): void;
};

export type ExtensionSocket = {
	message(data: string | Uint8Array<ArrayBuffer>): void;
	// The page closed it, or the server stopped.
	close(): void;
};

export type WebExtension = {
	id: string;
	// GET /ext/<id>/state: what the page reads before acting.
	state?(): Json;
	// GET /ext/<id>/socket opens a WebSocket handled by this.
	socket?(peer: ExtensionPeer): ExtensionSocket;
	// The team whose agents the page lists and opens. Read at each use;
	// undefined while there is none.
	agents?(): AgentsPort | undefined;
};

// The first extension's team, and after its agents the ones a resumed
// session left, ended and read-only.
export function agents_of(
	extensions: readonly WebExtension[],
	ended?: () => readonly EndedAgent[],
): AgentsPort | undefined {
	const team = extensions.map((e) => e.agents?.()).find(Boolean);

	return ended ? with_ended(team, ended) : team;
}

export type Json =
	| string
	| number
	| boolean
	| null
	| readonly Json[]
	| { readonly [key: string]: Json };

const plain = 'text/plain; charset=utf-8';

// The largest frame a page may send: a few seconds of 16 kHz audio.
export const max_frame = 256 * 1024;

// GET /ext/<id>/state or /ext/<id>/socket. The token was checked already;
// a socket also needs a same-origin Origin, which browsers always send.
export function extension_route(
	extensions: readonly WebExtension[],
	req: Request,
	url: URL,
	upgrade: Upgrade,
): Routed | 'upgraded' | undefined {
	const match = /^\/ext\/([a-z0-9-]+)\/(state|socket)$/.exec(
		url.pathname,
	);

	const extension =
		match && extensions.find((e) => e.id === match[1]);

	if (!match || !extension) return undefined;

	if (match[2] === 'state')
		return (
			extension.state && {
				status: 200,
				type: 'application/json',
				body: JSON.stringify(extension.state()),
			}
		);

	if (!extension.socket) return undefined;

	if (req.headers.get('origin') !== `http://${url.host}`)
		return { status: 403, type: plain, body: 'Forbidden origin.\n' };

	return upgrade((ws) => attach(ws, extension))
		? 'upgraded'
		: { status: 400, type: plain, body: 'Expected a WebSocket.\n' };
}

// A frame's bytes.
function frame_bytes(data: RawData) {
	if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data));

	return new Uint8Array(data);
}

// The text of a frame.
export const frame_text = (data: RawData) =>
	Buffer.from(frame_bytes(data)).toString('utf8');

// Binary frames reach the extension as bytes, the rest as text.
const frame = (data: RawData, binary: boolean) =>
	binary ? frame_bytes(data) : frame_text(data);

function attach(ws: WebSocket, extension: WebExtension) {
	const part = extension.socket?.({
		send: (data) => {
			if (ws.readyState === ws.OPEN) ws.send(data);
		},
		close: () => ws.close(),
	});

	ws.on('message', (data, binary) =>
		part?.message(frame(data, binary)),
	);
	ws.on('close', () => part?.close());
	ws.on('error', () => ws.terminate());
}
