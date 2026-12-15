// Project trust: whether files in the workspace that start programs may
// load (docs/trust.md).
// Ask once per folder. The closest saved parent decides for a folder below.
import type { AskOption, Questions } from '@svarness/ask-user';
import {
	decide_trust,
	type TrustDecision,
	type TrustStore,
} from '@svarness/model';
import { dirname } from 'node:path';
import { aborted } from 'node:util';

export type TrustOptions = {
	// The workspace folder, already a real path.
	cwd: string;
	store: TrustStore;
	questions: Questions;
	// --approve (true) or --no-approve (false), for this run.
	override?: boolean;
	// The Project trust setting (ask, always, never), read at each decision.
	setting: () => string;
};

type TrustChoice = AskOption & {
	trusted: boolean;
	// Saves the decision; absent for this session only.
	save?: () => void;
};

const why_default =
	'Project extensions and MCP servers load only in a trusted folder.';

export class ProjectTrust {
	readonly #options: TrustOptions;
	readonly #listeners = new Set<() => void>();
	// The answer given in this session, which wins over everything else.
	#answer?: boolean;
	#asking?: Promise<void>;
	// Why the last save failed.
	#error?: string;

	constructor(options: TrustOptions) {
		this.#options = options;
	}

	// True or false once decided; undefined while the user is to be asked.
	trusted(): boolean | undefined {
		return this.#decision().trusted;
	}

	// The decision and where it came from: this session's answer first,
	// then what `decide_trust` reads.
	#decision(): TrustDecision {
		if (this.#answer !== undefined)
			return {
				trusted: this.#answer,
				from: 'your answer this session',
			};

		const { cwd, store, override, setting } = this.#options;

		return decide_trust({
			cwd,
			store,
			override,
			setting: setting(),
			on_error: (message) => (this.#error = message),
		});
	}

	// What /trust says before it asks.
	describe(): string {
		const { trusted, from } = this.#decision();

		const state = {
			true: 'trusted',
			false: 'not trusted',
			undefined: 'not decided',
		}[String(trusted)];

		return [
			`This folder is ${state} (${from}).`,
			this.#error && `Trust file problem: ${this.#error}`,
		]
			.filter(Boolean)
			.join(' ');
	}

	// Calls `fn` when the decision changes in this session. Returns how to stop.
	listen(fn: () => void): () => void {
		this.#listeners.add(fn);

		return () => void this.#listeners.delete(fn);
	}

	// Asks the user unless already decided, or always with `again`. `why`
	// is the question's second half: what waits on the answer. False when
	// another question is waiting.
	ask(why = why_default, again = false): boolean {
		if (this.#asking) return true;

		if (!again && this.trusted() !== undefined) return true;

		if (this.#options.questions.pending) return false;

		void this.#question(why, new AbortController().signal);

		return true;
	}

	// Wait for trust without cancelling a question someone else started.
	async allow(why: string, signal: AbortSignal): Promise<boolean> {
		if (signal.aborted) return false;

		const trusted = this.trusted();

		if (trusted !== undefined) return trusted;

		const pending = this.#asking;

		if (pending)
			await Promise.race([pending, aborted(signal, pending)]);
		else await this.#question(why, signal);

		return !signal.aborted && this.trusted() === true;
	}

	#question(why: string, signal: AbortSignal) {
		const choices = this.#choices();

		this.#asking = this.#options.questions
			.ask_in_turn(
				{
					question: `Trust this folder? ${why}`,
					options: choices.map(({ label, description }) => ({
						label,
						description,
					})),
					multiple: false,
					free_text: false,
				},
				signal,
			)
			.then((answer) => {
				this.#asking = undefined;

				if (answer.kind === 'stopped') return;

				const picked =
					answer.kind === 'answered'
						? choices.find((c) => c.label === answer.picked[0])
						: undefined;

				this.#settle(picked);
			});

		return this.#asking;
	}

	#settle(choice: TrustChoice | undefined) {
		const before = this.trusted();

		try {
			choice?.save?.();
			this.#error = undefined;
		} catch (error) {
			this.#error =
				error instanceof Error ? error.message : String(error);
		}

		this.#answer = choice?.trusted ?? before ?? false;

		if (this.#answer !== before)
			for (const fn of this.#listeners) fn();
	}

	#choices(): TrustChoice[] {
		const { cwd, store } = this.#options;
		const parent = dirname(cwd);

		// No parent choice when the parent is the filesystem root.
		return [
			{
				label: 'Trust',
				description: `Saved for ${cwd}`,
				trusted: true,
				save: () => store.save(cwd, true),
			},
			...(parent === cwd || parent === dirname(parent)
				? []
				: [
						{
							label: 'Trust the parent folder',
							description: `Saved for ${parent} and the folders in it`,
							trusted: true,
							save: () => {
								store.save(parent, true);
								store.save(cwd, null);
							},
						},
					]),
			{
				label: 'Trust this session only',
				description: 'Not saved',
				trusted: true,
			},
			{
				label: 'Do not trust',
				description: `Saved for ${cwd}`,
				trusted: false,
				save: () => store.save(cwd, false),
			},
		];
	}
}

// /trust: says how the folder stands, then asks again.
export function trust_command(trust: ProjectTrust | undefined) {
	if (!trust) return 'Project trust applies to a live session.';

	return trust.ask(why_default, true)
		? `${trust.describe()} Choose in the question below.`
		: `${trust.describe()} Answer the waiting question first, then /trust again.`;
}
