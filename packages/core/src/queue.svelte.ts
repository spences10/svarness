// What the user sent while a turn was running. Messages and commands wait
// for the turn to end; a steering message joins the running turn at its
// next tool step, or waits like a message if the turn has none.
import {
	default_queue_modes,
	type CommandRun,
	type ImageAttachment,
	type QueuedItem,
	type QueueKind,
	type QueueModes,
	type TakenItem,
} from '@svarness/domain';

export class MessageQueue {
	items = $state<QueuedItem[]>([]);
	// Read each time a message goes out, so it can follow a setting.
	#modes: () => QueueModes;

	constructor(modes: () => QueueModes = () => default_queue_modes) {
		this.#modes = modes;
	}
	#next = 1;

	// Undefined for empty text. With `before`, it goes in front of that
	// item; if that item has gone (sent), at the front.
	add(
		text: string,
		images: readonly ImageAttachment[] = [],
		kind: QueueKind = 'message',
		before?: number,
		mail?: { commands?: readonly CommandRun[] },
	): QueuedItem | undefined {
		const commands = mail?.commands;
		const trimmed = text.trim();

		if (!trimmed) return undefined;

		const at =
			before === undefined
				? this.items.length
				: Math.max(
						0,
						this.items.findIndex((i) => i.id === before),
					);

		this.items.splice(at, 0, {
			id: this.#next++,
			text: trimmed,
			images: images.map((i) => ({ ...i })),
			kind,
			...(mail && { team: true }),
			...(commands?.length && {
				commands: commands.map((c) => ({ ...c })),
			}),
		});

		return $state.snapshot(this.items[at]);
	}

	// Removes and returns an item; without an id, the newest one.
	take(id?: number): TakenItem | undefined {
		const at =
			id === undefined
				? this.items.length - 1
				: this.items.findIndex((i) => i.id === id);

		if (at < 0) return undefined;
		const before = this.items[at + 1]?.id;
		const item = $state.snapshot(this.items.splice(at, 1)[0]);

		return before === undefined ? item : { ...item, before };
	}

	// The oldest item, removed. In follow-up mode `all`, a message also
	// takes the messages right behind it, up to the next command.
	shift(mode = this.#modes().follow_up): QueuedItem[] {
		const first = this.items[0];

		if (!first) return [];
		let count = 1;

		if (mode === 'all' && first.kind === 'message')
			while (this.items[count]?.kind === 'message') count++;

		return $state.snapshot(this.items.splice(0, count));
	}

	// Puts items back at the front, in order, e.g. after their send failed.
	put_back(items: readonly QueuedItem[]) {
		this.items.unshift(...items);
	}

	// The steering messages, removed, oldest first; in steering mode
	// one-at-a-time, only the oldest.
	take_steering(): QueuedItem[] {
		const first = this.items.findIndex((i) => i.kind === 'steer');

		if (first < 0) return [];

		if (this.#modes().steering !== 'all')
			return $state.snapshot(this.items.splice(first, 1));
		const steering = this.items.filter((i) => i.kind === 'steer');
		this.items = this.items.filter((i) => i.kind !== 'steer');

		return $state.snapshot(steering);
	}

	// Send now delivers waiting messages together, never a slash command.
	take_redirect() {
		if (this.items[0]?.kind === 'command') return [];
		this.settle();

		return this.shift('all');
	}

	// The turn ended: steering it did not take waits for the next turn.
	settle() {
		for (const item of this.items)
			if (item.kind === 'steer') item.kind = 'message';
	}
}
