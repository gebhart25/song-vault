/**
 * Keeps the screen on while someone is using the page. A web page can't change the phone's
 * own screen timeout, so this holds a screen wake lock, and lets go of it once `idleMs` has
 * passed with no touch, scroll or key press. After that the phone's own timeout applies.
 * Any later activity takes the lock again. The browser lets go of the lock while the page is
 * hidden (another app, the phone locked); coming back takes it again.
 *
 * Returns a function that stops it. Needs HTTPS; elsewhere it does nothing.
 */
export function keepScreenOn(idleMs: number): () => void {
	if (!('wakeLock' in navigator)) return () => {};
	let lock: WakeLockSentinel | null = null;
	let asking = false;
	let stopped = false;
	let idle = false;
	let lastActive = performance.now();

	function acquire() {
		if (stopped || idle || lock || asking || document.visibilityState !== 'visible') return;
		asking = true;
		navigator.wakeLock
			.request('screen')
			.then((l) => {
				asking = false;
				if (stopped || idle) {
					void l.release();
					return;
				}
				lock = l;
				l.addEventListener('release', () => {
					if (lock === l) lock = null;
				});
			})
			.catch(() => (asking = false));
	}

	function release() {
		const l = lock;
		lock = null;
		void l?.release().catch(() => {});
	}

	// Cheap enough to run on every event, auto-scroll's included: it only notes the time.
	function active() {
		lastActive = performance.now();
		idle = false;
		acquire();
	}

	function onVisibility() {
		if (document.visibilityState === 'visible') active();
	}

	const timer = setInterval(() => {
		if (!idle && performance.now() - lastActive > idleMs) {
			idle = true;
			release();
		}
	}, 10_000);

	const events = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const;
	for (const e of events) window.addEventListener(e, active, { passive: true });
	document.addEventListener('visibilitychange', onVisibility);
	acquire();

	return () => {
		stopped = true;
		clearInterval(timer);
		for (const e of events) window.removeEventListener(e, active);
		document.removeEventListener('visibilitychange', onVisibility);
		release();
	};
}
