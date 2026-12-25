(() => {
    const started = performance.now();
    let deadline;
    const bounded = new Promise((_, reject) => {
        deadline = setTimeout(() => reject(new Error('Session verification timed out')), 4500);
    });
    const cachedUser = () => {
        if (!ApiClient.token()) return null;
        try {
            const user = JSON.parse(localStorage.getItem('currentUser') || 'null');
            return typeof user?.id === 'string' && user.id && typeof user.name === 'string' && user.name ? user : null;
        } catch { return null; }
    };
    const unavailable = () => {
        window.BallaghBackendUnavailable = true;
        window.dispatchEvent(new Event('ballagh-network'));
        return {user: cachedUser(), unavailable: true};
    };
    const ready = (async () => {
        try {
            await Promise.race([ApiClient.ready, bounded]);
            const token = ApiClient.token();
            if (!token) return {user: null};
            if (!navigator.onLine || window.BallaghPlatform?.connected === false) {
                return unavailable();
            }
            if (ApiClient.needsMigration) return {user: await Promise.race([ApiClient.migrateSession(), bounded])};
            const {user} = await Promise.race([ApiClient.me(3500), bounded]);
            if (ApiClient.token() !== token) return {user: null};
            await ApiClient.setSession({user});
            return {user};
        } catch (error) {
            if (error.status === 401) {
                await Promise.race([ApiClient.clearSession({preserveWork: true}), bounded]).catch(() => {});
                return {user: null};
            }
            return unavailable();
        }
    })().finally(() => {
        clearTimeout(deadline);
        performance.measure('ballagh-session', {start: started, end: performance.now()});
    });
    window.BallaghSession = {ready};
    if (document.body.dataset.authRequired === 'true') {
        ready.then(({user, unavailable}) => {
            if (!user && !unavailable) location.replace('auth.html');
        });
    }
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
    window.addEventListener('storage', event => { if (event.key === 'ballagh-session') location.reload(); });
})();
