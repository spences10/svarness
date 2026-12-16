import { loaded_skills } from '@svarness/core';
import type {
	AgentInfo,
	ChatMessage,
	ContextBreakdown,
} from '@svarness/domain';
import { bar, compact } from '@svarness/presentation';

const none =
	'Project context and skills are unavailable in this mode.';

export function skills_text(
	info: AgentInfo | undefined,
	messages: readonly ChatMessage[],
) {
	if (!info) return none;

	const loaded = loaded_skills(messages);

	const lines = info.skills.map(
		(s) =>
			`${s.name} · ${s.scope}${s.hidden ? ' · not offered to the model' : ''}${loaded.includes(s.name) ? ' · loaded' : ''}\n  ${s.description}`,
	);

	return [
		info.skills.length
			? `Skills · ${info.skills.length} found, ${loaded.length} loaded this session`
			: 'No skills found. Add .agents/skills/<name>/SKILL.md here or in ~/.agents/skills.',
		loaded.length === 1
			? `Ask “Can we simplify the skill ${loaded[0]}?”`
			: 'Ask “Save what we just did as a workflow” to make a reusable skill.',
		...(lines.length
			? ['Type /skill: and press Tab to choose a skill.']
			: []),
		...lines,
		...info.warnings.map((w) => `Warning · ${w}`),
	].join('\n');
}

// Largest first, each as a share of what the last request sent.
export function breakdown_text(found: ContextBreakdown) {
	const { used, window, estimated, parts } = found;

	return [
		window
			? `Context · ${compact(used)} of ${compact(window)} tokens · ${Math.round((used / window) * 100)}%`
			: `Context · ${compact(used)} tokens`,
		`Estimated by part (${compact(estimated)}) and scaled to the ${compact(used)} input tokens sent in the last request.`,
		...parts.map(({ tokens, label }) => {
			const share = used > 0 ? `${bar(tokens / used, 12)} ` : '';

			return `${share}${compact(tokens).padStart(6)}  ${label}`;
		}),
	].join('\n');
}

type ContextServices = {
	agent_info?(): AgentInfo;
	context_breakdown?(): ContextBreakdown | undefined;
};

export function context_text(
	services: ContextServices | undefined,
	project: boolean,
) {
	const info = services?.agent_info?.();

	if (!info) return none;
	const found = services?.context_breakdown?.();

	return [
		found
			? breakdown_text(found) + '\n'
			: 'No request yet, so no sizes to show.\n',
		info.files.length
			? `Context files in the prompt · ${info.files.length}`
			: 'No context files in the prompt. AGENTS.md or CLAUDE.md in the workspace, a parent folder up to home, or ~/.agents are read.',
		...info.files.map((f) => `${f.path} · ${f.bytes} bytes`),
		project
			? ''
			: 'Project context is off (F2 settings); only ~/.agents files load.',
	]
		.filter(Boolean)
		.join('\n');
}
