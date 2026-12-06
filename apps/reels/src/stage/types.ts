/**
 * The conversation a reel shows, in the shape the browser twin reads
 * from its server (`Snapshot` and `WireMessage` in apps/web/src/wire.ts,
 * which @svarness/web does not export). Only the fields a scene sets
 * are listed; the stage fills the rest with the server's empty values.
 */
import type { ThemeData } from '@svarness/view';

export type ReelMessage = {
	readonly role: 'user' | 'assistant';
	readonly text: string;
};

export type ReelPhase = 'idle' | 'replying';

/** What the stage sends the page as one `snapshot` event. */
export type ReelSnapshot = {
	messages: ReelMessage[];
	phase: ReelPhase;
	activity: string | null;
	error: null;
	mode: 'auto' | 'ask';
	pending: null;
	pending_command: null;
	widgets: [];
	theme: ThemeData;
	check: string;
	queue: [];
	round_limit: null;
};

/** What a scene's script can do (src/stage/director.ts). */
export type Director = {
	/** Types into the composer, a key at a time, and sends it. */
	ask(text: string): Promise<void>;
	/** Streams a reply in, a few words at a time. */
	reply(text: string): Promise<void>;
	wait(ms: number): Promise<void>;
	/** Starts the conversation again, empty. */
	clear(): void;
};

/** One reel: a script played against the real browser twin. */
export type Scene = {
	readonly name: string;
	play(director: Director): Promise<void>;
};
