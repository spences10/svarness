// Project trust: whether files in the workspace that start programs may
// load (docs/trust.md). Today that is servers added by .svarness/mcp.json.
// The decision is asked once per folder, in a question both screens show,
// and saved by folder; the closest saved parent decides for a folder below.
import type { AskOption, Questions } from '@svarness/ask-user';
import type { TrustStore } from '@svarness/model';
import { dirname } from 'node:path';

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

// Trusted or not (undefined: not decided), and what decided it.
type TrustDecision = { trusted?: boolean; from: string };

const why_default =
	'Project MCP servers load only in a trusted folder.';

export class ProjectTrust {
	readonly #options: TrustOptions;
	readonly #listeners = new Set<() => void>();
	// The answer given in this session, which wins over everything else.
	#answer?: boolean;
	#asking = false;
	// Why the last save failed.
	#error?: string;

	constructor(options: TrustOptions) {
		this.#options = options;
	}

	// True or false once decided; undefined while the user is to be asked.
	trusted(): boolean | undefined {
		return this.#decision().trusted;
	}

	// The decision and where it came from.
	#decision(): TrustDecision {
		const { override, setting } = this.#options;

		if (this.#answer !== undefined)
			return {
				trusted: this.#answer,
				from: 'your answer this session',
			};

		if (override !== undefined)
			return {
				trusted: override,
				from: override ? '--approve' : '--no-approve',
			};
		const saved = this.#saved();

		if (saved)
			return {
				trusted: saved.trusted,
				from: `saved for ${saved.path}`,
			};

		if (setting() === 'always')
			return { trusted: true, from: 'Project trust: Always (F2)' };

		if (setting() === 'never')
			return { trusted: false, from: 'Project trust: Never (F2)' };

		return { from: 'not decided yet' };
	}

	#saved() {
		try {
			return this.#options.store.saved(this.#options.cwd);
		} catch (error) {
			this.#error =
				error instanceof Error ? error.message : String(error);

			return undefined;
		}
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
		const choices = this.#choices();
		this.#asking = true;

		void this.#options.questions
			.ask(
				{
					question: `Trust this folder? ${why}`,
					options: choices.map(({ label, description }) => ({
						label,
						description,
					})),
					multiple: false,
					free_text: false,
					dismissed:
						'nothing more loads and it asks again next start',
				},
				new AbortController().signal,
			)
			.then((answer) => {
				this.#asking = false;

				const picked =
					answer.kind === 'answered'
						? choices.find((c) => c.label === answer.picked[0])
						: undefined;

				this.#settle(picked);
			});

		return true;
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
