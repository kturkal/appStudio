import type { Change } from '../shared/protocol';
import { api } from './api';

type Tab = 'design' | 'screens';
export type Theme = 'auto' | 'light' | 'dark';

function fromHash(): { tab: Tab; path: string } {
	const hash = decodeURIComponent(location.hash.slice(1));
	if (hash === 'screens') return { tab: 'screens', path: '/' };
	return { tab: 'design', path: hash.startsWith('design:') ? hash.slice('design:'.length) || '/' : '/' };
}

/** State shared by the Design and Screens pages. */
export const studio = $state({
	...fromHash(),
	device: localStorage.getItem('appstudio:device') ?? 'iphone-15',
	theme: (localStorage.getItem('appstudio:theme') ?? 'auto') as Theme,
	changes: [] as Change[],
	error: ''
});

export function openScreen(path: string): void {
	studio.path = path;
	studio.tab = 'design';
}

export function rememberLocation(): void {
	const hash = studio.tab === 'screens' ? 'screens' : `design:${studio.path}`;
	history.replaceState(null, '', `#${hash}`);
	localStorage.setItem('appstudio:device', studio.device);
}

export async function refreshChanges(): Promise<void> {
	try {
		studio.changes = await api.changes();
		studio.error = '';
	} catch (error) {
		studio.error = String((error as Error).message);
	}
}

const systemDark = matchMedia('(prefers-color-scheme: dark)');

/** Put the chosen theme on <html>; `auto` follows the operating system. */
export function applyTheme(): void {
	const resolved = studio.theme === 'auto' ? (systemDark.matches ? 'dark' : 'light') : studio.theme;
	document.documentElement.dataset.theme = resolved;
	localStorage.setItem('appstudio:theme', studio.theme);
}
systemDark.addEventListener('change', applyTheme);
