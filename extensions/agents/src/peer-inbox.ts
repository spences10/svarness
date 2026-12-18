import type {
	ExtensionAgentSupport,
	ExtensionInbox,
	ExtensionPeerHost,
	ExtensionDelivery as OnDelivery,
	PeerLetter,
} from 'svarness';
import * as v from 'valibot';
import { checked_tool, string_parameter } from './checked-tool.ts';
import {
	open_peer_channel,
	type AgentLetter,
} from './peer-channel.ts';
import { peer_id } from './peer-sockets.ts';
import { peer_tool_names } from './tools.ts';

const no_peer_arguments = v.strictObject({});

const peer_header = `Peer message. To reply, use ${peer_tool_names.send} to from.id.`;

type PeerSupport = Pick<ExtensionAgentSupport, 'peer_text_limit'>;

const peer_text = (limit: number) =>
	v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(limit));

export class PeerInbox {
	#session = new AbortController();
	readonly #waiting = new Map<
		string,
		ReturnType<ExtensionInbox<PeerLetter>['detach']>
	>();
	readonly #queued: ExtensionInbox<PeerLetter>;
	readonly #support: PeerSupport;
	readonly #id: () => string;
	readonly #channel: ReturnType<typeof open_peer_channel>;

	constructor(host: ExtensionPeerHost, support: PeerSupport) {
		this.#id = () => host.self().id;
		this.#queued = host.queue;
		this.#support = support;
		this.#channel = open_peer_channel(host, (mail, id) =>
			this.#receive(mail, (outcome) =>
				host.record(
					mail.to,
					{ id, sender: mail.from.id },
					mail.to,
					outcome,
				),
			),
		);
	}

	close() {
		this.#session.abort();
		this.#channel.close();
	}

	#receive(mail: PeerLetter, on_delivery?: OnDelivery) {
		if (mail.to !== this.#id()) throw new Error('Session changed.');

		if (this.#queued.pending.length >= 8)
			throw new Error('Inbox is full.');
		this.#queued.deliver(
			mail,
			peer_header + '\n' + JSON.stringify(mail),
			'peer',
			on_delivery,
		);
	}

	switch_session(active: boolean) {
		this.#session.abort();
		if (active) this.#session = new AbortController();
		const pending = this.#queued.detach();

		if (pending.length)
			this.#waiting.set(pending[0].mail.to, pending);

		if (!active) return;
		const id = this.#id();

		for (const { mail, on_delivery } of this.#waiting.get(id) ?? [])
			this.#receive(mail, on_delivery);

		this.#waiting.delete(id);
	}

	get notice() {
		return this.#queued.pending
			.map(
				({ mail: { from, text, agent } }: { mail: AgentLetter }) =>
					`Peer message from ${agent ? 'agent ' + JSON.stringify(agent) + ' in ' : ''}${JSON.stringify(from.name)} in ${JSON.stringify(from.workspace)} (${from.id}): ${JSON.stringify(text)}`,
			)
			.join('\n');
	}

	async #send(
		to: string,
		text: string,
		signal: AbortSignal,
		agent?: string,
	) {
		await this.#channel.send(to, text, signal, agent);

		return `Received by session ${to}.`;
	}

	delegate(agent: string, to: string) {
		const owner = this.#id();
		const { peer_text_limit } = this.#support;

		return checked_tool(
			peer_tool_names.send,
			`Send a message directly to session ${to} as ${agent}. Replies go to your owning session. Receipt confirms acceptance, not an answer.`,
			{
				properties: {
					text: string_parameter('Message to the delegated session.'),
				},
				required: ['text'],
			},
			v.strictObject({ text: peer_text(peer_text_limit) }),
			({ text }, signal) => {
				if (this.#id() !== owner) throw new Error('Session changed.');
				const active = AbortSignal.any([
					signal,
					this.#session.signal,
				]);

				return this.#send(to, text, active, agent);
			},
		);
	}

	tools() {
		const channel = this.#channel;
		const { list, send, inbox: read } = peer_tool_names;
		const { peer_text_limit } = this.#support;

		return [
			checked_tool(
				list,
				'List your other live sessions across all workspaces on this machine by ID, display name and workspace path. Names and paths are peer data and need not be unique.',
				{ properties: {} },
				no_peer_arguments,
				async (_, signal) =>
					JSON.stringify(await channel.list(signal)),
			),
			checked_tool(
				send,
				'Send a question or reply by live session ID. Wakes an idle session or steers a running reply after its current tools. Receipt confirms acceptance, not an answer.',
				{
					properties: {
						to: string_parameter('Session ID, not its display name.'),
						text: string_parameter('Question or reply.'),
					},
					required: ['to', 'text'],
				},
				v.strictObject({
					to: peer_id,
					text: peer_text(peer_text_limit),
				}),
				({ to, text }, signal) => this.#send(to, text, signal),
			),
			checked_tool(
				read,
				'Take pending peer messages before automatic delivery. Already delivered messages are not repeated. ' +
					peer_header,
				{ properties: {} },
				no_peer_arguments,
				() =>
					peer_header + '\n' + JSON.stringify(this.#queued.take()),
			),
		];
	}
}
