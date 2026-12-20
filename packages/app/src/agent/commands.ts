import { loaded_skills } from '@svarness/core';
import type {
	AgentInfo,
	ChatMessage,
	CommandReport,
	ContextBreakdown,
	ReportSection,
} from '@svarness/domain';
import { compact, type ReportNotice } from '@svarness/presentation';

const none =
	'Project context and skills are unavailable in this mode.';

export function skills_report(
	info: AgentInfo | undefined,
	messages: readonly ChatMessage[],
): CommandReport | string {
	if (!info) return none;
	const loaded = loaded_skills(messages);
	const sections: ReportSection[] = [];

	for (const [scope, skills] of Object.entries(
		Object.groupBy(info.skills, (s) => s.scope),
	)) {
		if (!skills) continue;
		sections.push({
			title: scope === 'user' ? 'shared' : scope,
			rows: skills.map((s) => ({
				label: s.name,
				value:
					[
						loaded.includes(s.name) && 'loaded',
						s.hidden && 'not offered to the model',
					]
						.filter(Boolean)
						.join(' · ') || undefined,
				tone: loaded.includes(s.name) ? 'success' : 'muted',
				detail: s.description,
			})),
		});
	}

	if (!info.skills.length)
		sections.push({
			text: 'No skills found. Add .agents/skills/<name>/SKILL.md here or ask to save a personal skill.',
		});

	if (info.warnings.length)
		sections.push({
			title: 'Warnings',
			rows: info.warnings.map((label) => ({
				label,
				tone: 'warning',
			})),
		});
	sections.push({
		text:
			loaded.length === 1
				? `Ask “Can we simplify the skill ${loaded[0]}?”`
				: 'Ask “Save what we just did as a workflow” to make a reusable skill.',
	});

	return {
		title: 'Skills',
		summary: `${info.skills.length} found, ${loaded.length} loaded this session`,
		sections,
		actions: info.skills.length
			? [{ command: '/skill: + Tab', description: 'Choose a skill' }]
			: [],
	};
}

type ContextServices = {
	agent_info?(): AgentInfo;
	context_breakdown?(): ContextBreakdown | undefined;
};

export function context_report(
	services: ContextServices | undefined,
	project: boolean,
): ReportNotice | string {
	const info = services?.agent_info?.();

	if (!info) return none;
	const found = services?.context_breakdown?.();
	const sections: ReportSection[] = [];
	const report: ReportNotice = { title: 'Context', sections };

	if (found) {
		const { used, window, estimated, parts } = found;
		report.summary = window
			? `${compact(used)} of ${compact(window)} tokens`
			: `${compact(used)} tokens`;

		if (window)
			report.lines = [
				{
					directive: 'progress',
					args: { label: 'Window', value: used, max: window },
				},
			];
		sections.push({
			title: 'Last request',
			text: `Estimated by part (${compact(estimated)}) and scaled to the ${compact(used)} input tokens sent in the last request.`,
			rows: parts.map(({ tokens, label }) => ({
				label,
				value: compact(tokens),
				share: used > 0 ? tokens / used : undefined,
			})),
		});
	} else report.summary = 'No request yet, so no sizes to show.';
	sections.push(
		info.files.length
			? {
					title: `Context files in the prompt · ${info.files.length}`,
					collapsed: true,
					rows: info.files.map((f) => ({
						label: f.path,
						value: `${f.bytes} bytes`,
					})),
				}
			: {
					text: 'No context files in the prompt. AGENTS.md or CLAUDE.md in the workspace, a parent folder up to home, or ~/.agents are read.',
				},
	);

	if (!project)
		sections.push({
			text: 'Project context is off (F2 settings); only ~/.agents files load.',
		});

	return report;
}
