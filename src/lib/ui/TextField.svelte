<script lang="ts">
	type Props = { label: string; value: string | undefined; rows?: number; maxlength?: number };
	let { label, value = $bindable(), rows, maxlength = 300 }: Props = $props();
	const id = $props.id();
</script>

<div class="field">
	<label for={id}>{label}</label>
	{#if rows}
		<textarea {id} {rows} {maxlength} bind:value></textarea>
	{:else}
		<input {id} type="text" {maxlength} bind:value={() => value ?? '', (text) => (value = text)} />
	{/if}
</div>
