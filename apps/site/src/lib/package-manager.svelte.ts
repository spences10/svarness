/** The package manager the install commands are shown for, kept per browser. */
import {
	default_package_manager,
	launchers,
	type PackageManager,
} from '#lib/messaging.ts';

/** The localStorage key for the choice. */
export const package_manager_key = 'svarness-package-manager';

export const is_package_manager = (
	value: unknown,
): value is PackageManager =>
	launchers.some((item) => item.id === value);

/**
 * The choice, shared by every command on the page. It starts as the
 * default so the prerendered HTML and the first client render agree;
 * `restore_package_manager` applies a stored one once mounted.
 */
export const package_manager = $state({
	current: default_package_manager,
});

/** Shows the commands for a manager and keeps the choice for the next visit. */
export function choose_package_manager(manager: PackageManager) {
	package_manager.current = manager;

	try {
		localStorage.setItem(package_manager_key, manager);
	} catch {
		// Private windows may refuse storage; the choice still applies.
	}
}

/** Applies the choice from an earlier visit, if there is one. */
export function restore_package_manager() {
	try {
		const stored = localStorage.getItem(package_manager_key);

		if (is_package_manager(stored)) package_manager.current = stored;
	} catch {
		// Storage refused: keep the default.
	}
}
