export type ChangeStatus =
	| 'applying'
	| 'applied'
	| 'stale'
	| 'failed'
	| 'reverted'
	| 'pending'
	| 'declined'
	| 'blocked';

export type FileChange = {
	path: string;
	before: string | null;
	after: string;
	status: ChangeStatus;
	error?: string;
	omitted?: boolean;
};

export type ChangeReport = {
	summary: string;
	details?: string;
	warnings?: readonly string[];
};
