<script lang="ts">
	import Button from '#lib/Button.svelte';
	import ItemCard from '#lib/ItemCard.svelte';
	import { items } from '#lib/items';
</script>

<h1>Your plans</h1>
<p class="lead">Three things coming up this week.</p>

<div class="list">
	{#each items as item (item.id)}
		<ItemCard {item} />
	{/each}
</div>

<Button>Add a plan</Button>

<style>
	h1 {
		margin: 0;
		font-size: 30px;
	}
	.lead {
		margin: 6px 0 20px;
		color: #6b7280;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: 24px;
	}
</style>
