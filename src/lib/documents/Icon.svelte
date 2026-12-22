<svelte:options css="injected" />

<script lang="ts">
	const paths = {
		email: 'M2 5h20v14H2zM2 5l10 8 10-8',
		phone: 'M6 2l4 5-2.5 3c1.5 3 3.5 5 6.5 6.5L17 14l5 4c-1 3-3 4-5 4C9 21 3 14 2 7c0-2 1-4 4-5z',
		address: 'M2 11L12 3l10 8M5 9v12h14V9M10 21v-6h4v6',
		linkedin: 'M3 3h18v18H3zM8 10v7M8 7v.5M12 17v-7M12 13c0-4 5-4 5 0v4',
		website: 'M12 2a10 10 0 100 20 10 10 0 000-20zM2 12h20M12 2c-6 6-6 14 0 20M12 2c6 6 6 14 0 20'
	};
	let { name }: { name: keyof typeof paths } = $props();
</script>

<svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>

<style>
	svg {
		width: 6.2mm;
		height: 6.2mm;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.4;
	}
</style>
