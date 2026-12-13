<script lang="ts">
	import '@fontsource-variable/bitcount-grid-double/full.css';
	import Design from './Design.svelte';
	import Screens from './Screens.svelte';
	import { DEVICES, DEVICE_GROUPS } from './devices';
	import { applyTheme, refreshChanges, rememberLocation, studio, type Theme } from './state.svelte';

	const THEMES: { id: Theme; label: string }[] = [
		{ id: 'light', label: 'Light' },
		{ id: 'dark', label: 'Dark' },
		{ id: 'auto', label: 'Auto' }
	];

	const pending = $derived(studio.changes.filter((c) => c.status === 'pending').length);

	refreshChanges();
	// The plugin announces every change-log update over Vite's dev socket, so
	// edits resolved by the coding agent show up here without polling.
	import.meta.hot?.on('appstudio:changes', refreshChanges);

	$effect(rememberLocation);
	$effect(applyTheme);
</script>

<div class="shell">
	<header>
		<strong class="brand">appStudio</strong>
		<nav>
			<button class:active={studio.tab === 'design'} onclick={() => (studio.tab = 'design')}>
				Design{#if pending}<span class="count">{pending}</span>{/if}
			</button>
			<button class:active={studio.tab === 'screens'} onclick={() => (studio.tab = 'screens')}>Screens</button>
		</nav>
		<div class="themes" role="group" aria-label="Theme">
			{#each THEMES as theme (theme.id)}
				<button class:active={studio.theme === theme.id} onclick={() => (studio.theme = theme.id)}>{theme.label}</button>
			{/each}
		</div>
		<label class="device">
			Device
			<select bind:value={studio.device}>
				{#each DEVICE_GROUPS as group (group)}
					<optgroup label={group}>
						{#each DEVICES.filter((d) => d.group === group) as device (device.id)}
							<option value={device.id}>{device.name} ({device.width}×{device.height})</option>
						{/each}
					</optgroup>
				{/each}
			</select>
		</label>
	</header>

	{#if studio.error}<p class="error">{studio.error}</p>{/if}

	<main>
		{#if studio.tab === 'design'}<Design />{:else}<Screens />{/if}
	</main>
</div>

<style>
	/* Ice theme: cool light grays, pale blue accents, and a fine paper grain on every surface. */
	:global(:root) {
		--bg: #e9eef2;
		--panel: #f4f7f9;
		--field: #fcfdfe;
		--button: #edf2f6;
		--button-hover: #e1e9f0;
		--line: #d5dee6;
		--line-strong: #c1cdd8;
		--text: #2a3742;
		--muted: #6c7b89;
		--accent: #8cc3ea;
		--accent-soft: #dcedf9;
		--accent-ink: #2b6f9f;
		--warn-bg: #fbf1d3;
		--warn-text: #77591a;
		--error-bg: #fae1e3;
		--error-text: #8c2530;
		--highlight: rgba(255, 255, 255, 0.7);
		--shadow: rgba(70, 100, 130, 0.28);
		--bezel: #2b3640;
		--brand-from: #7dbbe6;
		--brand-to: #2f76ab;
		--grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .3 0 0 0 0 .42 0 0 0 0 .54 0 0 0 .34 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
		color-scheme: light;
	}
	/* Dark: the same ice, at night. */
	:global(:root[data-theme='dark']) {
		--bg: #151a20;
		--panel: #1c232a;
		--field: #12171c;
		--button: #252f39;
		--button-hover: #2e3a46;
		--line: #2a343f;
		--line-strong: #3a4755;
		--text: #dde6ee;
		--muted: #8898a7;
		--accent: #6fb0e4;
		--accent-soft: #1e3447;
		--accent-ink: #a3d3f6;
		--warn-bg: #3a321b;
		--warn-text: #edd38f;
		--error-bg: #4a2126;
		--error-text: #ffd5d8;
		--highlight: rgba(255, 255, 255, 0.05);
		--shadow: rgba(0, 0, 0, 0.55);
		--bezel: #05070a;
		--brand-from: #c4e4fa;
		--brand-to: #6fb0e4;
		--grain: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .8 0 0 0 0 .9 0 0 0 0 1 0 0 0 .16 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
		color-scheme: dark;
	}
	:global(html),
	:global(body) {
		margin: 0;
		height: 100%;
		background: var(--bg) var(--grain);
		color: var(--text);
		font: 13px/1.4 system-ui, -apple-system, sans-serif;
	}
	:global(#appstudio) {
		height: 100%;
	}
	:global(button),
	:global(input),
	:global(select),
	:global(textarea) {
		font: inherit;
		color: inherit;
	}
	:global(button) {
		background: var(--button);
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		padding: 4px 10px;
		cursor: pointer;
	}
	:global(button:hover) {
		background: var(--button-hover);
	}
	:global(input),
	:global(select),
	:global(textarea) {
		background: var(--field);
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		padding: 4px 6px;
		min-width: 0;
	}
	:global(input:focus),
	:global(select:focus),
	:global(textarea:focus) {
		outline: 1px solid var(--accent);
		border-color: var(--accent);
	}

	.shell {
		display: flex;
		flex-direction: column;
		height: 100%;
	}
	header {
		display: flex;
		align-items: center;
		/* In a narrow window the device picker shrinks first; only then do the controls wrap. */
		flex-wrap: wrap;
		gap: 6px 12px;
		padding: 8px 14px;
		background: var(--panel) var(--grain);
		border-bottom: 1px solid var(--line);
		box-shadow: 0 1px 0 var(--highlight) inset;
		position: relative;
		z-index: 1;
	}
	.brand {
		/* A light weight gives small dots with open space between them. */
		font: 200 30px/1 'Bitcount Grid Double Variable', system-ui, sans-serif;
		font-variation-settings: 'ELSH' 0, 'ELXP' 0, 'CRSV' 0.5;
		display: inline-block;
		padding: 2px 0;
		/* Icy gradient through the dots (grain would swallow dots this small). */
		background-image: linear-gradient(175deg, var(--brand-from) 10%, var(--brand-to) 90%);
		-webkit-background-clip: text;
		background-clip: text;
		-webkit-text-fill-color: transparent;
		color: var(--brand-to);
	}
	nav {
		display: flex;
		gap: 4px;
	}
	nav button {
		background: none;
		border-color: transparent;
		color: var(--muted);
	}
	nav button.active {
		background: var(--accent-soft);
		color: var(--accent-ink);
	}
	.count {
		margin-left: 6px;
		padding: 0 6px;
		border-radius: 8px;
		background: var(--accent-soft);
		color: var(--accent-ink);
		font-size: 11px;
	}
	.themes {
		margin-left: auto;
		display: flex;
	}
	.themes button {
		border-radius: 0;
		margin-left: -1px;
		color: var(--muted);
	}
	.themes button:first-child {
		border-radius: 6px 0 0 6px;
	}
	.themes button:last-child {
		border-radius: 0 6px 6px 0;
	}
	.themes button.active {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent-ink);
		position: relative;
	}
	.device {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--muted);
		/* A small basis, so a narrow header shrinks the picker before wrapping to a second row. */
		flex: 1 1 90px;
		max-width: 340px;
		min-width: 90px;
	}
	.device select {
		flex: 1;
		min-width: 0;
		text-overflow: ellipsis;
	}
	main {
		flex: 1;
		min-height: 0;
	}
	.error {
		margin: 0;
		padding: 6px 14px;
		background: var(--error-bg);
		color: var(--error-text);
	}
</style>
