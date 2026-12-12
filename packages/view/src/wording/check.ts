// The result of a check run and of a loaded skill, as both apps show them.

export const check_passed_text = 'Check passed';

export const check_failed_text = 'Check failed';

export function check_heading(exit_code: number | null) {
	const label =
		exit_code === 0 ? check_passed_text : check_failed_text;

	const exit =
		exit_code === null ? 'no exit code' : `exit ${exit_code}`;

	return `${label} · ${exit}`;
}

export const skill_loaded_text = 'Skill loaded';
