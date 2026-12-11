// The keys named under the composer, one list for both screens so their
// wording and order cannot drift. A key one screen does not have is left
// out there: the browser twin has no Ctrl+T or Ctrl+C (a page cannot quit),
// and its pins have no key.

export type KeyScreen = 'terminal' | 'web';

type KeyHint = {
	text: string;
	// While idle, while a reply runs, or both.
	when: 'idle' | 'busy' | 'both';
	// The only screen that has the key; absent: both.
	only?: KeyScreen;
	// Shown only while there is a suggestion or a pin to act on.
	needs?: 'suggestion' | 'pins';
	// Shown only while Enter during a reply does this; absent: either.
	enter?: 'steers' | 'queues';
	// The page names it only while the terminal has sent it commands to list.
	needs_commands?: boolean;
};

const key_hint_list: KeyHint[] = [
	{ text: 'Tab take suggestion', when: 'idle', needs: 'suggestion' },
	{ text: '^X unpin', when: 'both', only: 'terminal', needs: 'pins' },
	{ text: 'Enter steer', when: 'busy', enter: 'steers' },
	{ text: '^Enter queue', when: 'busy', enter: 'steers' },
	{ text: 'Enter queue', when: 'busy', enter: 'queues' },
	{ text: '^Enter steer', when: 'busy', enter: 'queues' },
	{ text: 'Esc stop', when: 'busy' },
	{ text: '/ commands', when: 'both', needs_commands: true },
	{ text: '^T thinking', when: 'both', only: 'terminal' },
	{ text: '^Z undo', when: 'idle' },
	{ text: 'F2 settings', when: 'both' },
	{ text: '^C ^C quit', when: 'idle', only: 'terminal' },
];

// The key line under the composer.
export function key_hints(
	screen: KeyScreen,
	state: {
		idle: boolean;
		suggestion?: boolean;
		pins?: boolean;
		// The page has commands to list; the terminal always has.
		commands?: boolean;
		// The "Enter during a reply" setting is Queue, not Steer.
		enter_queues?: boolean;
	},
): string {
	const shown = (hint: KeyHint) =>
		(!hint.only || hint.only === screen) &&
		(hint.when === 'both' ||
			hint.when === (state.idle ? 'idle' : 'busy')) &&
		(!hint.needs || !!state[hint.needs]) &&
		(!hint.enter ||
			hint.enter === (state.enter_queues ? 'queues' : 'steers')) &&
		(!hint.needs_commands ||
			screen === 'terminal' ||
			!!state.commands);

	return key_hint_list
		.flatMap((hint) => (shown(hint) ? [hint.text] : []))
		.join(' · ');
}

// What the first Ctrl+C says in the terminal, while a second one quits.
export const quit_again_text = 'Press Ctrl+C again to quit';
