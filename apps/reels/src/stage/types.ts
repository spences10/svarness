/**
 * The conversation a reel shows is the browser twin's own snapshot
 * (apps/web/src/wire/index.ts), so a scene can use everything the page can
 * draw: thinking, changes, commands, widgets and the queue.
 */
import type {
	CommandRun,
	QueueKind,
	WidgetRecord,
} from '@svarness/core';
import type {
	Snapshot,
	WireAgent,
	WireMessage,
	WireView,
} from '@svarness/web/wire';

export type ReelSnapshot = Snapshot;

export type ReelMessage = WireMessage;

/** A file change as a scene writes it; `before` is absent for a new file. */
export type ReelChange = {
	readonly path: string;
	readonly before?: string;
	readonly after: string;
};

/** A widget as a scene writes it; the stage fills in the rest. */
export type ReelWidget = Pick<WidgetRecord, 'source' | 'args'> & {
	readonly text?: string;
	readonly data?: unknown;
};

/** The build supplies the hash of the demo view. */
export type ReelView = Pick<WireView, 'name' | 'data'>;

/** A shell command as a scene writes it. */
export type ReelCommand = Pick<CommandRun, 'command'> & {
	readonly output: string;
	readonly exit_code?: number;
};

/** What a scene's script can do (src/stage/director.ts). */
/** Holds and resumes every wait of a playing scene. */
export type ReelControls = {
	pause(): void;
	resume(): void;
};

export type Director = {
	/** Types into the composer, a key at a time, and sends it. */
	ask(text: string): Promise<void>;
	/** Streams the model's reasoning into a Thinking block. */
	think(text: string): Promise<void>;
	/** Streams reply text in, a few words at a time. */
	reply(text: string): Promise<void>;
	/** A file change in the reply. */
	change(change: ReelChange): Promise<void>;
	/** A shell command in the reply, its output arriving line by line. */
	run(command: ReelCommand): Promise<void>;
	/** Renders the demo view in the reply. */
	view(view: ReelView): Promise<void>;
	/** Shows the current team and delivers an agent's report. */
	agents(rows: WireAgent[]): void;
	result(name: string, body: string): void;
	/** A live widget in the reply; returns its id. */
	widget(widget: ReelWidget): number;
	/** Moves a widget from its reply into the pinned panel. */
	pin(id: number): Promise<void>;
	/** Types a message while the model replies; it waits in the queue. */
	queue(text: string, kind?: QueueKind): Promise<void>;
	/** Ends the reply and sends what was queued. */
	finish(): Promise<void>;
	/** Clicks what `selector` finds, once it is drawn. */
	click(selector: string): Promise<void>;
	/** A caption over the reel, or none. */
	title(text: string | null): void;
	/** Moves the camera onto what `selector` finds, or back out. */
	look(selector: string | null, zoom?: number): Promise<void>;
	wait(ms: number): Promise<void>;
	/** Starts the conversation again, empty. */
	clear(): void;
	/** The shape the reel plays in. */
	readonly shape: Shape;
};

export type Shape = 'wide' | 'tall';

/** One reel: a script played against the real browser twin. */
export type Scene = {
	readonly name: string;
	play(director: Director): Promise<void>;
};
