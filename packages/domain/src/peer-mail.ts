export type SessionPeer = {
	id: string;
	name: string;
	workspace: string;
};

export type PeerLetter = {
	from: SessionPeer;
	to: string;
	text: string;
};

export type MentionTarget = {
	name: string;
	kind: string;
	detail: string;
} & (
	| { command: string }
	| { send: (body: string) => Promise<string> }
);

export type MentionProvider = {
	command: string;
	title: string;
	scoped_title: string;
	targets(
		scoped: boolean,
		signal: AbortSignal,
	): Promise<MentionTarget[]>;
};
