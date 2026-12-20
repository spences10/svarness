import type { Step } from './step.ts';

export const providers: Step = async ({ say, head, next, num }) => {
	await head();
	await say(
		[
			'Everything so far used a scripted model. A real one is the same app with a provider behind it.',
			'',
			'To leave the demo: press Ctrl+C twice, then start `svarness` without `--demo` in your project (`npx svarness`). It opens the pickers you need. Press Esc to skip setup.',
			'',
			'- `/login` stores an API key, or signs in where the provider offers it. Keys are masked as you type.',
			'- `/model` picks a provider and model from those with credentials. The session remembers the choice. Use F2 → Model → Save as default or `/model default` to start new sessions with it.',
			`- The Thinking setting (F2) sets how much a reasoning model reasons, from Off to Max. Step ${num('thinking')} showed the block it fills.`,
			'- F2 → Model → Codex speed switches OpenAI Codex from Standard to Fast. Fast uses more of your allowance.',
			'- Provider API key environment variables, such as `OPENAI_API_KEY`, also work.',
			'- `/extensions` lists loaded files and failures. Use F2 to change which extensions load, then `/reload` to apply changes.',
			'- Personal role (F2) edits the role shared across projects. You can also ask the agent to change it.',
			'- “Always use that approach for migrations” saves an editable project skill. `/skills` lists skills, `/skill:name` uses one directly and `/context` lists project instructions.',
			'',
			'`/login`, `/model`, `/skills` and `/context` need a live launch, so they do nothing in this tour.',
			'',
			next(),
		].join('\n'),
	);
};
