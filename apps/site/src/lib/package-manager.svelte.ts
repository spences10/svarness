import {
	default_package_manager,
	launchers,
	type PackageManager,
} from '#lib/messaging.ts';

export const package_manager_key = 'svarness-package-manager';

export const is_package_manager = (
	value: unknown,
): value is PackageManager =>
	launchers.some((item) => item.id === value);

export const package_manager = $state({
	current: default_package_manager,
});

export function choose_package_manager(manager: PackageManager) {
	package_manager.current = manager;

	try {
		localStorage.setItem(package_manager_key, manager);
	} catch {}
}

export function restore_package_manager() {
	try {
		const stored = localStorage.getItem(package_manager_key);

		if (is_package_manager(stored)) package_manager.current = stored;
	} catch {}
}
