<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import TabBar from '#lib/TabBar.svelte';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="app">
	{@render children()}
</div>
<TabBar />

<style>
	:global(body) {
		margin: 0;
		background: #f3f4f6;
		color: #111827;
		font-family: system-ui, -apple-system, sans-serif;
	}
	.app {
		padding: 56px 20px 96px;
	}
</style>
