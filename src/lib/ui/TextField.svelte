<script lang="ts">
	type Props = {
		label: string;
		value: string | undefined;
		rows?: number;
		maxlength?: number;
		hint?: string;
		oninput?: () => void;
	};
	let { label, value = $bindable(), rows, maxlength = 300, hint, oninput }: Props = $props();
	const id = $props.id();
	const hintId = `${id}-hint`;
</script>

<div class="field">
	<label for={id}>{label}</label>
	{#if rows}
		<textarea
			{id}
			{rows}
			{maxlength}
			aria-describedby={hint ? hintId : undefined}
			bind:value
			{oninput}></textarea>
	{:else}
		<input
			{id}
			type="text"
			{maxlength}
			aria-describedby={hint ? hintId : undefined}
			bind:value={() => value ?? '', (text) => (value = text)}
			{oninput}
		/>
	{/if}
	{#if hint}<p class="hint" id={hintId}>{hint}</p>{/if}
</div>
