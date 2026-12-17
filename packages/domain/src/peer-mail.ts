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

export const peer_text_limit = 1500;

export const peer_tool_names = {
	list: 'session_list',
	send: 'session_send',
	inbox: 'session_inbox',
} as const;

export type PeerChannel = {
	list(signal: AbortSignal): Promise<SessionPeer[]>;
	send(to: string, text: string, signal: AbortSignal): Promise<void>;
	close(): void;
};
