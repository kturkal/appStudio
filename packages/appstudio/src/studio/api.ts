import type { Change, ChangeInput, Screen, ScreensResponse } from '../shared/protocol';

/** The studio lives at `<base>/__appstudio/`; the app itself is served from `<base>`. */
const STUDIO = location.pathname.replace(/\/$/, '');
export const APP_BASE = STUDIO.replace(/\/__appstudio$/, '');
export const MCP_URL = `${location.origin}${STUDIO}/mcp`;

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
	const response = await fetch(`${STUDIO}/api${path}`, {
		method,
		headers: body ? { 'content-type': 'application/json' } : undefined,
		body: body ? JSON.stringify(body) : undefined
	});
	const data = await response.json();
	if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
	return data as T;
}

export const api = {
	changes: () => call<Change[]>('/changes'),
	record: (input: ChangeInput) => call<{ change: Change | null }>('/changes', 'POST', input),
	update: (id: string, after: string) => call<{ change: Change }>('/changes/update', 'POST', { id, after }),
	resolve: (ids: string[], status: 'applied' | 'dismissed') => call('/changes/resolve', 'POST', { ids, status }),
	clearResolved: () => call('/changes/clear-resolved', 'POST', {}),
	screens: () => call<ScreensResponse>('/screens'),
	addScreen: (name: string, path: string) => call<Screen>('/screens', 'POST', { name, path }),
	removeScreen: (path: string) => call(`/screens?path=${encodeURIComponent(path)}`, 'DELETE')
};
