<script lang="ts">
	import '../app.css';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import favicon from '#lib/assets/favicon.svg';
	import { m } from '#lib/paraglide/messages.js';
	import { notification } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';

	let { data, children }: LayoutProps = $props();
	let dark = $state(document.documentElement.dataset.theme === 'dark');

	const links = [
		{ href: resolve('/'), label: m.nav_analyse },
		{ href: resolve('/records'), label: m.nav_records },
		{ href: resolve('/profile'), label: m.nav_profile },
		{ href: resolve('/settings'), label: m.nav_settings }
	];
	const isCurrent = (href: string) =>
		href === resolve('/') ? page.url.pathname === href : page.url.pathname.startsWith(href);

	function toggleTheme() {
		dark = !dark;
		document.documentElement.dataset.theme = dark ? 'dark' : 'light';
		localStorage.setItem('theme', dark ? 'dark' : 'light');
	}

	afterNavigate(({ type }) => {
		if (type !== 'enter') document.querySelector<HTMLElement>('h1')?.focus();
	});
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<a class="skip" href="#main">{m.skip_link()}</a>
<header>
	<span class="brand">apply</span>
	{#if data.settings}
		<nav aria-label={m.nav_label()}>
			{#each links as { href, label } (href)}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above -->
				<a {href} aria-current={isCurrent(href) ? 'page' : undefined}>{label()}</a>
			{/each}
		</nav>
	{/if}
	<button type="button" class="theme" aria-pressed={dark} onclick={toggleTheme}>
		{m.theme_dark()}
	</button>
</header>

<main id="main" tabindex="-1">
	{#if data.storageFailed}
		<h1 tabindex="-1">{m.storage_title()}</h1>
		<Problem code="storage" />
	{:else}
		{@render children()}
	{/if}
</main>

<div class={['notification', { visible: notification.message }]} role="status">
	{notification.message}
</div>

<style>
	.skip {
		position: absolute;
		left: var(--space-4);
		top: -4rem;
		z-index: 3;
		padding: var(--space-2) var(--space-4);
		background: var(--surface);
	}
	.skip:focus {
		top: var(--space-2);
	}
	header {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-6);
		align-items: center;
		padding: var(--space-3) var(--space-6);
		background: var(--surface);
		border-bottom: 1px solid var(--border);
	}
	.brand {
		font: 700 var(--step-3) / 1 var(--font-display);
		text-transform: uppercase;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-5);
	}
	nav a {
		padding: var(--space-2) 0;
		border-bottom: 2px solid transparent;
		color: var(--text-muted);
		text-decoration: none;
	}
	nav a:hover {
		color: var(--text);
	}
	nav a[aria-current] {
		border-color: var(--text);
		color: var(--text);
		font-weight: 600;
	}
	.theme {
		margin-left: auto;
	}
	.theme[aria-pressed='true'] {
		background: var(--text);
		color: var(--canvas);
	}
	main {
		max-width: 84rem;
		margin-inline: auto;
		padding: var(--space-6);
	}
	main:focus {
		outline: none;
	}
	.notification {
		position: fixed;
		right: var(--space-5);
		bottom: var(--space-5);
		z-index: 2;
		max-width: min(26rem, calc(100vw - 3rem));
	}
	.notification.visible {
		padding: var(--space-3) var(--space-4);
		background: var(--text);
		color: var(--canvas);
	}
	@media (max-width: 40rem) {
		header,
		main {
			padding-inline: var(--space-4);
		}
	}
</style>
