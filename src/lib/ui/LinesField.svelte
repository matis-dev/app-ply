<script lang="ts">
	/** A text area for a list: one entry per line. */
	type Props = { label: string; lines: string[]; rows?: number };
	let { label, lines = $bindable(), rows = 5 }: Props = $props();
	const id = $props.id();
</script>

<div class="field">
	<label for={id}>{label}</label>
	<textarea {id} {rows} bind:value={() => lines.join('\n'), (text) => (lines = text.split('\n'))}
	></textarea>
</div>
