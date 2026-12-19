import { createInMemoryTransportPair } from '@earendil-works/pi-mcp/testing';
import type { ExtensionJsonObject } from 'svarness';
import * as v from 'valibot';
import { json_object } from '../config.ts';

export type Answer = (
	method: string,
	params: ExtensionJsonObject,
) => ExtensionJsonObject;

export function fake_server(
	capabilities: ExtensionJsonObject,
	answer: Answer,
	instructions?: string,
) {
	const pair = createInMemoryTransportPair();

	void pair.server.start();
	pair.server.onMessage((message) => {
		if (!('method' in message) || !('id' in message)) return;
		const params = v.parse(json_object, message.params ?? {});

		void pair.server.send({
			jsonrpc: '2.0',
			id: message.id,
			result:
				message.method === 'initialize'
					? {
							protocolVersion: params.protocolVersion ?? null,
							capabilities,
							serverInfo: { name: 'fake', version: '1' },
							...(instructions && { instructions }),
						}
					: answer(message.method, params),
		});
	});

	return pair.client;
}
