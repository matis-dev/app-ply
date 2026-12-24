<script lang="ts">
	import '../app.css';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import favicon from '#lib/assets/favicon.svg';
	import { m } from '#lib/paraglide/messages.js';
	import BackupReminder from '#lib/ui/BackupReminder.svelte';
	import { notification } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';

	let { data, children }: LayoutProps = $props();
	let dark = $state(document.documentElement.dataset.theme === 'dark');

	const links = [
		{ route: '/jobs', href: resolve('/jobs/[[job]]', {}), label: m.nav_jobs },
		{ route: '/', href: resolve('/'), label: m.nav_analyse },
		{ route: '/records', href: resolve('/records'), label: m.nav_records },
		{
			route: '/profile',
			href: resolve('/profile/[[section=profileSection]]', {}),
			label: m.nav_profile
		},
		{ route: '/settings', href: resolve('/settings'), label: m.nav_settings }
	];
	const isCurrent = (route: string) =>
		route === '/' ? page.route.id === route : page.route.id?.startsWith(route);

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
	<span class="brand">{m.app_name()}</span>
	{#if data.settings}
		<nav aria-label={m.nav_label()}>
			{#each links as { route, href, label } (route)}
				<a {href} aria-current={isCurrent(route) ? 'page' : undefined}>{label()}</a>
			{/each}
		</nav>
	{/if}
	<div class="tools">
		{#if data.settings}<BackupReminder />{/if}
		<button type="button" class="theme" onclick={toggleTheme}>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				{#if dark}
					<circle cx="12" cy="12" r="4" />
					<path
						d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
					/>
				{:else}
					<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
				{/if}
			</svg>
			{dark ? m.theme_light() : m.theme_dark()}
		</button>
	</div>
</header>

<main id="main" tabindex="-1">
	{#if data.storageFailed}
		<div class="pane stack">
			<h1 tabindex="-1">{m.storage_title()}</h1>
			<Problem code="storage" />
		</div>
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
		background: var(--canvas);
	}
	.skip:focus {
		top: var(--space-2);
	}
	header,
	main {
		max-width: 100rem;
		margin-inline: auto;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-1);
		align-items: end;
		padding: var(--space-4) clamp(0.5rem, 2vw, 1.75rem) 0;
		color: var(--cover-ink);
	}
	.brand {
		margin: 0 var(--space-5) var(--space-3) var(--space-2);
		font: 700 1.875rem / 1 var(--font-display);
		white-space: nowrap;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-1);
	}
	nav a {
		padding: 0.7rem 1.35rem;
		background: var(--cover-raised);
		border-radius: var(--radius-tab) var(--radius-tab) 0 0;
		color: var(--cover-ink);
		font-weight: 600;
		text-decoration: none;
		white-space: nowrap;
	}
	nav a:hover {
		text-decoration: underline;
	}
	nav a[aria-current] {
		background: var(--canvas);
		color: var(--text);
	}
	header :focus-visible {
		outline-color: var(--cover-ink);
		outline-offset: -4px;
	}
	nav a[aria-current]:focus-visible {
		outline-color: var(--focus);
	}
	.tools {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		margin: 0 0 var(--space-1) auto;
	}
	/* Not a tab and not a sheet button: plain lettering on the cover, level with the tabs. */
	.theme {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		padding-inline: var(--space-3);
		border: 0;
		color: var(--cover-ink);
		font-size: var(--step-0);
	}
	.theme:hover {
		background: var(--cover-raised);
	}
	.theme svg {
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	main {
		width: calc(100% - 2 * clamp(0.5rem, 2vw, 1.75rem));
		min-height: calc(100vh - 6rem);
		margin-bottom: var(--space-5);
		background: var(--canvas);
		border-radius: 0 0 6px 6px;
		overflow: clip;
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
		border-radius: var(--radius);
		color: var(--canvas);
	}
	@media (max-width: 74rem) {
		.brand {
			margin-bottom: var(--space-2);
		}
		/*
		 * The tabs take their own row, so the open one still touches the sheet. Wide enough for the
		 * backup reminder, which would otherwise wrap below them.
		 */
		nav {
			order: 1;
			width: 100%;
		}
	}
	/* Where the labels do not fit side by side, they take two lines, and the tabs stay in one row. */
	@media (max-width: 43rem) {
		nav {
			flex-wrap: nowrap;
			gap: 0 2px;
		}
		nav a {
			display: grid;
			flex: 1 1 auto;
			place-content: center;
			padding: var(--space-3) 0.3rem;
			font-size: 0.8125rem;
			text-align: center;
			white-space: normal;
		}
	}
</style>
