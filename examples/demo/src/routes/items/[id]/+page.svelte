<script lang="ts">
	import Button from '#lib/Button.svelte';

	let { data } = $props();
</script>

<a class="back" href="/">Back</a>
<h1>{data.item.title}</h1>
<p class="meta">{data.item.place} · {data.item.when}</p>
<p class="summary">{data.item.summary}</p>

<Button>Mark as done</Button>

<style>
	.back {
		color: #2f6bff;
		text-decoration: none;
		font-weight: 600;
	}
	h1 {
		margin: 16px 0 4px;
		font-size: 28px;
	}
	.meta {
		margin: 0;
		color: #6b7280;
	}
	.summary {
		margin: 20px 0 28px;
		font-size: 17px;
		line-height: 1.5;
	}
</style>
