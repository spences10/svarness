export type WorkspaceResult = {
	branch: string;
	kept: boolean;
	commits: number;
	diffstat: string;
	base?: string;
	note?: string;
};

export type AgentWorkspace = {
	branch: string;
	close(): Promise<WorkspaceResult>;
};
