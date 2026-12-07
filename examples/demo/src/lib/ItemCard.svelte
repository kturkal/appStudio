<script lang="ts">
	import type { Item } from './items';

	let { item }: { item: Item } = $props();
</script>

<a class="card" href="/items/{item.id}">
	<h2>{item.title}</h2>
	<p class="meta">{item.place} · {item.when}</p>
</a>

<style>
	.card {
		display: block;
		padding: 16px;
		border-radius: 16px;
		background: white;
		color: inherit;
		text-decoration: none;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
	}
	h2 {
		margin: 0 0 4px;
		font-size: 17px;
	}
	.meta {
		margin: 0;
		color: #6b7280;
		font-size: 14px;
	}
</style>
