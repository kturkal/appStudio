<script lang="ts">
	let reminders = $state(true);
</script>

<h1>Settings</h1>

<label class="row">
	<span>Reminders</span>
	<input type="checkbox" bind:checked={reminders} />
</label>
<p class="hint">{reminders ? 'You will get a reminder an hour before each plan.' : 'Reminders are off.'}</p>

<style>
	h1 {
		margin: 0 0 20px;
		font-size: 30px;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 16px;
		border-radius: 16px;
		background: white;
		font-size: 17px;
	}
	.hint {
		margin: 10px 16px;
		color: #6b7280;
		font-size: 14px;
	}
</style>
