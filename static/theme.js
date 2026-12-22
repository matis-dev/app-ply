// Before first paint, so a dark-theme visit never flashes white.
document.documentElement.dataset.theme =
	localStorage.getItem('theme') ??
	(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
