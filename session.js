(() => {
    const started = performance.now();
    let deadline;
    const bounded = new Promise((_, reject) => {
        deadline = setTimeout(() => reject(new Error('Session verification timed out')), 7500);
    });
    const ready = (async () => {
        try {
            await Promise.race([ApiClient.ready, bounded]);
            const token = ApiClient.token();
            if (!token) return {user: null};
            if (!navigator.onLine || window.BallaghPlatform?.connected === false) {
                return {user: null, unavailable: true};
            }
            if (ApiClient.needsMigration) return {user: await Promise.race([ApiClient.migrateSession(), bounded])};
            const {user} = await Promise.race([ApiClient.me(), bounded]);
            if (ApiClient.token() !== token) return {user: null};
            await ApiClient.setSession({user});
            return {user};
        } catch (error) {
            if (error.status === 401) {
                await Promise.race([ApiClient.clearSession({preserveWork: true}), bounded]).catch(() => {});
                return {user: null};
            }
            return {user: null, unavailable: true};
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
