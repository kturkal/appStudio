<script lang="ts">
	import { page } from '$app/state';

	const tabs = [
		{ href: '/', label: 'Plans' },
		{ href: '/settings', label: 'Settings' }
	];
</script>

<nav>
	{#each tabs as tab (tab.href)}
		<a href={tab.href} class:current={page.url.pathname === tab.href}>{tab.label}</a>
	{/each}
</nav>

<style>
	nav {
		position: fixed;
		inset: auto 0 0 0;
		display: flex;
		padding: 10px 0 24px;
		background: white;
		border-top: 1px solid #e5e7eb;
	}
	a {
		flex: 1;
		text-align: center;
		color: #6b7280;
		text-decoration: none;
		font-size: 13px;
		font-weight: 600;
	}
	a.current {
		color: #2f6bff;
	}
</style>
