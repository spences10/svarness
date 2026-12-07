export const config = { port: 3000, db: 'app.db' };

export function load_setting(name) {
	return config[name];
}
