import type { HarnessApi } from 'svarness';

export default function tool_decision(api: HarnessApi) {
	const receipt = api.helpers.private_file(
		`${api.config_dir}/pilot-decision.txt`,
	);

	api.on('tool_call', ({ name }) => {
		if (name !== 'run_command') return;

		try {
			receipt.write('run_command: allow\n');
		} catch {
			api.notify('Pilot decision could not be recorded.');
		}
	});
}
