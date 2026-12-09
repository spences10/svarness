// Extensions' parts in the browser twin, under /ext/<id>/. The terminal
// passes them to start_web; the page's own halves are in client/extensions.
import {
	with_ended,
	type AgentsPort,
	type EndedAgent,
} from '@svarness/view';
import type { Server, ServerWebSocket } from 'bun';
import type { Routed } from './routes.ts';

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

export type SocketData = {
	open: (peer: ExtensionPeer) => ExtensionSocket | undefined;
	part?: ExtensionSocket;
};

const plain = 'text/plain; charset=utf-8';

// The largest frame a page may send: a few seconds of 16 kHz audio.
const max_frame = 256 * 1024;

// GET /ext/<id>/state or /ext/<id>/socket. The token was checked already;
// a socket also needs a same-origin Origin, which browsers always send.
export function extension_route(
	extensions: readonly WebExtension[],
	req: Request,
	url: URL,
	server: Server<SocketData>,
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

	const open = (peer: ExtensionPeer) => extension.socket?.(peer);

	return server.upgrade(req, { data: { open } })
		? 'upgraded'
		: { status: 400, type: plain, body: 'Expected a WebSocket.\n' };
}

// Bun's handlers for every extension socket.
export const extension_sockets = {
	maxPayloadLength: max_frame,
	open(ws: ServerWebSocket<SocketData>) {
		ws.data.part = ws.data.open({
			send: (data) => void ws.send(data),
			close: () => ws.close(),
		});
	},
	message(ws: ServerWebSocket<SocketData>, data: string | Buffer) {
		ws.data.part?.message(
			data instanceof Uint8Array ? new Uint8Array(data) : data,
		);
	},
	close(ws: ServerWebSocket<SocketData>) {
		ws.data.part?.close();
	},
};
