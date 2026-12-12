import type { Step } from './step.ts';

export const providers: Step = async ({ say, head, next, num }) => {
	await head();
	await say(
		[
			'Everything so far used a scripted model. A real one is the same app with a provider behind it.',
			'',
			'To leave the demo: press Ctrl+C twice, then start `svarness` without `--demo` in your project (`npx svarness`). In that session:',
			'',
			'- `/login` stores an API key, or signs in where the provider offers it. Keys are masked as you type.',
			'- `/model` lists models from providers with credentials. Type to filter; Enter chooses the first match unless you move with the arrows. The session remembers the choice. Use F2 → Model → Save as default or `/model default` to start new sessions with it.',
			`- The Thinking setting (F2) sets how much a reasoning model reasons, from Off to Max. Step ${num('thinking')} showed the block it fills.`,
			'- Provider API key environment variables, such as `OPENAI_API_KEY`, also work.',
			'- `/agents` opens the team picker. Enter opens a conversation. In an agent, only `/agents` works. Choose `Back to parent session` for other commands and pins.',
			'- Click an agent result to read it, then the command count to see outcomes. Questions stay visible even when delivered with a result.',
			'- Open two live sessions in one workspace and ask one to message the other. Click the unread peer count to read the mail without starting a turn or clearing the inbox.',
			'- Personal role (F2) edits the role shared across projects. You can also ask the agent to change it.',
			'- A real model is given your `AGENTS.md` and `.agents/skills`; `/skills` and `/context` list them (docs: skills).',
			'',
			'`/login`, `/model`, `/skills` and `/context` need a live launch, so they do nothing in this tour.',
			'',
			next(),
		].join('\n'),
	);
};
