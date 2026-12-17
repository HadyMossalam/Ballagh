(() => {
    const ready = (async () => {
        try {
            await ApiClient.ready;
            const token = ApiClient.token();
            if (!token) return {user: null};
            if (ApiClient.needsMigration) return {user: await ApiClient.migrateSession()};
            const {user} = await ApiClient.me();
            if (ApiClient.token() !== token) return {user: null};
            await ApiClient.setSession({user});
            return {user};
        } catch (error) {
            if (error.status === 401 || error.status === 403) {
                await ApiClient.clearSession();
                return {user: null};
            }
            return {user: null, unavailable: true};
        }
    })();
    window.BallaghSession = {ready};
    if (document.body.dataset.authRequired === 'true') {
        ready.then(({user, unavailable}) => {
            if (!user && !unavailable) location.replace('auth.html');
        });
    }
    window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
    window.addEventListener('storage', event => { if (event.key === 'ballagh-session') location.reload(); });
})();
