import {
	policy_guardrails,
	shipped_policy,
	type LoadedPolicy,
} from '@svarness/local';

// The file-backed part of settings, never a second copy in SQLite.
export class GuardrailSettings {
	policy: () => LoadedPolicy = shipped_policy;
	propose_outside?: (enabled: boolean) => Promise<void>;
	#revision = $state(0);
	policy_changed() {
		this.#revision++;
	}
	get guardrails() {
		return policy_guardrails(this.policy());
	}
	get review_outside() {
		// oxlint-disable-next-line no-meaningless-void-operator -- reads the state so this getter reruns when it changes
		void this.#revision;
		const loaded = this.policy();

		return loaded.error === undefined &&
			!loaded.policy.review_outside.value
			? 'off'
			: 'on';
	}
	get outside_lock() {
		// oxlint-disable-next-line no-meaningless-void-operator -- reads the state so this getter reruns when it changes
		void this.#revision;
		const loaded = this.policy();

		if (loaded.error !== undefined) return loaded.error;

		if (!this.propose_outside)
			return 'User policy unavailable in this session.';

		return loaded.policy.review_outside.source === 'project'
			? 'Required by project policy.'
			: '';
	}
}
