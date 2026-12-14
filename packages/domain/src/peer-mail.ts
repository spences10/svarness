// A live conversation's history ID is its address; its title is only a label.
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

// Small enough for a full inbox to fit in one tool result.
export const peer_text_limit = 1500;

export type PeerChannel = {
	list(signal: AbortSignal): Promise<SessionPeer[]>;
	send(to: string, text: string, signal: AbortSignal): Promise<void>;
	close(): void;
};
