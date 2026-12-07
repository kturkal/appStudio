<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children, onclick }: { children: Snippet; onclick?: () => void } = $props();
</script>

<button {onclick}>{@render children()}</button>

<style>
	button {
		padding: 12px 18px;
		border: none;
		border-radius: 12px;
		background: #2f6bff;
		color: white;
		font-size: 16px;
		font-weight: 600;
	}
</style>
