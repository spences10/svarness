import { brand_text, key_hints } from '@svarness/view';
import { drawn } from '../../stage/director.ts';
import type { Scene } from '../../stage/types.ts';
import { look, run_tests } from '../project.ts';

// Put a terminal frame around the same transcript the browser renders.
// The client's #app stays mounted while the terminal is the only pane.
function terminal() {
	const pane = document.createElement('section');
	const style = document.createElement('style');

	style.textContent = `
		body {
			display: grid; grid-template-columns: 43fr 57fr; gap: 20px;
			padding: 48px 24px; font-size: 20px;
		}
		.terminal, #app {
			min-width: 0; min-height: 0; border: 1px solid var(--border);
			border-radius: 12px; display: flex; flex-direction: column;
			overflow: hidden;
		}
		.terminal::before, #app::before {
			background: var(--surface); color: var(--accent); font-weight: bold;
			padding: .5em 1em; border-bottom: 1px solid var(--border);
		}
		.terminal::before { content: 'Terminal'; }
		#app::before { content: 'Browser  ·  /web'; }
		.terminal:not(.opened) { grid-column: 1/-1; width: min(100%, 38em); justify-self: center; }
		.terminal:not(.opened) + #app { visibility: hidden; position: absolute; }
		#app .app, #app .transcript-wrap { flex: 1; min-height: 0; }
		.terminal > strong { color: var(--accent); margin: .4rem 16px; }
		.terminal .mirror { flex: 1; margin: .95rem 16px; overflow: hidden; }
		.terminal .draft { margin: 0 16px; border: 1px solid var(--accent); border-radius: 8px; padding: .6em 1ch; }
		.terminal .draft::after { content: '▊'; color: var(--accent); }
		.terminal small { color: var(--muted); margin: .5em 16px 1em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
		@media (max-width: 600px) {
			body {
				grid-template-columns: 1fr; grid-template-rows: 246px minmax(0, 1fr);
				gap: 8px; padding: 6px; font-size: 14px; line-height: 1.35;
			}
			.terminal:not(.opened) { grid-row: 1/-1; height: 55%; align-self: center; }
			.terminal > strong { margin-block: .25em; }
			.terminal .mirror { margin-block: 0; }
			.terminal .draft { margin-block: .45em; padding-block: .25em; }
			.terminal small { display: none; }
			.terminal::before, #app::before { padding-block: .35em; }
			.transcript { padding-block: .35em; }
			.mirror > div, .log > div { margin-top: .4lh !important; }
		}
	`;
	pane.className = 'terminal';
	pane.inert = true;
	pane.innerHTML = `
		<strong>${brand_text}</strong>
		<div class="mirror"></div>
		<div class="draft"></div>
		<small>${key_hints('terminal', { idle: true })}</small>
	`;
	pane.append(style);
	document.querySelector('.terminal')?.remove();
	document.body.prepend(pane);

	return pane;
}

export const twin_scene: Scene = {
	name: 'twin',
	async play(director) {
		const pane = terminal();
		const draft = pane.querySelector('.draft')!;
		const mirror = pane.querySelector('.mirror')!;
		const log = await drawn('.log');

		const field = await drawn<HTMLTextAreaElement>(
			'.composer textarea',
		);

		const type = () => (draft.textContent = field.value);

		const observer = new MutationObserver(() => {
			mirror.replaceChildren(
				...[...log.children].map((row) => row.cloneNode(true)),
			);
			mirror.scrollTop = mirror.scrollHeight;
		});

		observer.observe(log, {
			childList: true,
			characterData: true,
			subtree: true,
		});
		field.addEventListener('input', type);

		try {
			await director.ask('How do I run the tests?');
			field.removeEventListener('input', type);
			draft.textContent = '';
			await director.reply('Run `pnpm test`.');
			await director.finish();
			await director.wait(850);

			for (const key of '/web') {
				draft.append(key);
				await director.wait(150);
			}

			await director.wait(650);
			draft.textContent = '';
			pane.classList.add('opened');
			await director.wait(1150);
			await director.ask('Run them.');
			await run_tests(director, 1);
			await director.click(look.header);
			await director.reply('Both tests pass.');
			await director.finish();
			await director.wait(3500);
		} finally {
			observer.disconnect();
			field.removeEventListener('input', type);
		}
	},
};
