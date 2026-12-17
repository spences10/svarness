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
			'- `/model` picks a provider and model from those with credentials. The session remembers the choice. Use F2 → Model → Save as default or `/model default` to start new sessions with it.',
			`- The Thinking setting (F2) sets how much a reasoning model reasons, from Off to Max. Step ${num('thinking')} showed the block it fills.`,
			'- Provider API key environment variables, such as `OPENAI_API_KEY`, also work.',
			'- `/agents` opens the team picker. Enter opens a conversation. From an agent, choose `Back to parent session` in the picker to return.',
			'- Click an agent result to read it, then the command count to see outcomes. Questions stay visible even when delivered with a result.',
			'- Open two live sessions, type `@` and select a Session row. Write a message and press Enter. An idle session starts a turn. A running session gets the message after its current tool calls.',
			'- Use `/room` to create or switch rooms and invite members. The composer shows the active room. Use `/room @all` to message its members and `/room history` to follow threads live. Enter expands a thread. Use `/room plan edit` to assign work and `/room plan` to see decisions.',
			'- When a model groups independent questions, :key[Tab] moves between them. Review your answers before sending them together.',
			'- Personal role (F2) edits the role shared across projects. You can also ask the agent to change it.',
			'- After a fix, ask “Save that as a replay” to try the same task again. “Could a cheaper model do this?” checks existing results without starting paid trials.',
			'- “Always use that approach for migrations” saves an editable project skill. `/skills` lists skills, `/skill:name` uses one directly and `/context` lists project instructions.',
			'',
			'`/login`, `/model`, `/skills` and `/context` need a live launch, so they do nothing in this tour.',
			'',
			next(),
		].join('\n'),
	);
};
