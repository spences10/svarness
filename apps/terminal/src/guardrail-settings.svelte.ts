import {
	policy_guardrails,
	shipped_policy,
	update_user_layer,
	type LoadedPolicy,
} from '@svarness/local';

const unavailable = 'User policy unavailable in this session.';

// The file-backed part of settings, never a second copy in SQLite.
export class GuardrailSettings {
	policy: () => LoadedPolicy = shipped_policy;
	#revision = $state(0);
	policy_changed() {
		this.#revision++;
	}
	// The user chose this in settings, so it goes straight into the user
	// policy file with no review.
	set_review_outside(enabled: boolean) {
		const file = this.policy().files.user;

		if (!file) throw new Error(unavailable);
		update_user_layer(file, { review_outside: enabled });
		this.policy_changed();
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

		if (!loaded.files.user) return unavailable;

		return loaded.policy.review_outside.source === 'project'
			? 'Required by project policy.'
			: '';
	}
}
