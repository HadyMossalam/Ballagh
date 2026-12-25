const ApiClient = (() => {
    const tokenKey = "authToken";
    const currentUserKey = "currentUser";
    const sessionKey = 'ballagh-session';
    const native = window.BallaghPlatform?.native === true;
    const secure = window.BallaghPlatform?.plugins.SecureStorage;
    const storageKey = 'ballagh.session.v1';
    const transientKey = 'ballagh.session.transient.v1';
    const nativeSessionHint = 'ballagh-native-session';
    let nativeToken = '';
    const ready = native ? Promise.resolve().then(async () => {
        if (!secure) throw new Error('Secure session storage is unavailable.');
        const transient = sessionStorage.getItem(nativeSessionHint);
        nativeToken = (await secure.internalGetItem({prefixedKey: transient ? transientKey : storageKey, sync: false})).data || '';
    }) : Promise.resolve();
    ready.catch(() => {});
    const apiBase = (() => {
        const configuredBase = window.APP_CONFIG?.apiBaseUrl;
        if (configuredBase) {
            return configuredBase.replace(/\/+$/, "");
        }

        const script = Array.from(document.scripts).find((item) => {
            return (item.getAttribute("src") || "").includes("api-client.js");
        });
        const scriptUrl = script ? new URL(script.getAttribute("src"), window.location.href) : new URL("./", window.location.href);
        const basePath = scriptUrl.pathname.replace(/[^/]*$/, "");
        return `${scriptUrl.origin}${basePath}api`;
    })();

    function token() {
        return native ? nativeToken : localStorage.getItem(tokenKey) || localStorage.getItem(sessionKey) || '';
    }

    async function setSession(data, remember = true) {
        if (data.token) {
            if (!native || !secure) throw new Error('Secure session storage is unavailable.');
            const key = remember ? storageKey : transientKey;
            await secure.internalSetItem({prefixedKey: key, data: data.token, sync: false, access: 1});
            await secure.internalRemoveItem({prefixedKey: remember ? transientKey : storageKey, sync: false});
            if (remember) sessionStorage.removeItem(nativeSessionHint);
            else sessionStorage.setItem(nativeSessionHint, 'yes');
            nativeToken = data.token;
        }
        if (data.user) {
            if (!native) {
                localStorage.setItem(sessionKey, 'yes');
                localStorage.removeItem(tokenKey);
            }
            localStorage.setItem(currentUserKey, JSON.stringify(data.user));
            let users = [];
            try {
                const cached = JSON.parse(localStorage.getItem("siteUsers") || "[]");
                if (Array.isArray(cached)) users = cached;
            } catch { /* Stale optional profile cache. */ }
            const nextUsers = users.some((user) => user.id === data.user.id)
                ? users.map((user) => user.id === data.user.id ? { ...user, ...data.user } : user)
                : [...users, data.user];
            localStorage.setItem("siteUsers", JSON.stringify(nextUsers));
        }
    }

    async function clearSession({preserveWork = false} = {}) {
        const user = localStorage.getItem(currentUserKey);
        if (user && !preserveWork) {
            try { await window.BallaghReportDrafts?.clear(JSON.parse(user).id); } catch { /* Expired local draft. */ }
        }
        if (native && secure) {
            await secure.internalRemoveItem({prefixedKey: storageKey, sync: false});
            await secure.internalRemoveItem({prefixedKey: transientKey, sync: false});
            sessionStorage.removeItem(nativeSessionHint);
            nativeToken = '';
        }
        localStorage.removeItem(tokenKey);
        localStorage.removeItem(currentUserKey);
        localStorage.removeItem(sessionKey);
        localStorage.removeItem('siteUsers');
    }

    async function request(path, options = {}) {
        await ready;
        if (native && !window.APP_CONFIG?.apiBaseUrl) throw new Error('Configure the Ballagh HTTPS gateway for this app build.');
        const url = path.startsWith("/api/")
            ? `${apiBase}${path.slice(4)}`
            : path;
        const headers = {
            "Content-Type": "application/json",
            ...(options.headers || {})
        };

        if (!native) headers['X-Ballagh-Web'] = '1';
        const currentToken = native ? nativeToken : localStorage.getItem(tokenKey);
        if (currentToken) {
            headers.Authorization = `Bearer ${currentToken}`;
        }

        let status, text;
        if (native) {
            options.signal?.throwIfAborted();
            const response = await window.BallaghPlatform.plugins.CapacitorHttp.request({
                url, headers, method: options.method || 'GET',
                data: options.body ? JSON.parse(options.body) : undefined,
                connectTimeout: options.timeout ?? 10000, readTimeout: options.timeout ?? 45000, disableRedirects: true
            });
            options.signal?.throwIfAborted();
            status = response.status;
            text = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
        } else if (options.onProgress) {
            ({status, text} = await upload(url, headers, options));
        } else {
            const deadline = AbortSignal.timeout(options.timeout ?? 20000);
            const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
            const response = await fetch(url, {...options, signal, headers, credentials: 'same-origin'});
            status = response.status;
            text = await response.text();
        }
        let data = {};

        try {
            data = text ? JSON.parse(text) : {};
        } catch {
            const fallback = text
                ? text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160)
                : "Empty response";
            throw new Error(`API returned non-JSON response: ${fallback}`);
        }

        if (status < 200 || status >= 300) {
            const fallback = text
                ? text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160)
                : "Request failed";
            throw Object.assign(new Error(data.error || `HTTP ${status}: ${fallback}`), {status});
        }

        return data;
    }

    function upload(url, headers, options) {
        return new Promise((resolve, reject) => {
            const http = new XMLHttpRequest();
            http.open(options.method, url);
            http.timeout = 45000;
            for (const [name, value] of Object.entries(headers)) http.setRequestHeader(name, value);
            http.upload.onprogress = event => {
                if (event.lengthComputable) options.onProgress(event.loaded / event.total);
            };
            http.onload = () => resolve({status: http.status, text: http.responseText});
            http.onerror = http.ontimeout = () => reject(new TypeError('Upload interrupted. Try again.'));
            http.send(options.body);
        });
    }

    return {
        ready,
        request,
        setSession,
        clearSession,
        token,
        get needsMigration() { return !native && Boolean(localStorage.getItem(tokenKey)); },
        async migrateSession() {
            const {user} = await request('/api/auth/session', {method:'POST'});
            await setSession({user});
            return user;
        },
        login: (email, password, remember = true) => request("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({ email, password, remember })
        }),
        register: (payload) => request("/api/auth/register", {
            method: "POST",
            body: JSON.stringify(payload)
        }),
        logout: () => request("/api/auth/logout", { method: "POST" }).then(async result => {
            await clearSession();
            return result;
        }),
        me: (timeout = 6500) => request("/api/me", {timeout, cache: 'no-store'}),
        notifications: () => request("/api/me/notifications", {cache: "no-store"}),
        home: () => request("/api/me/home", {cache: "no-store"}),
        towQuote: payload => request("/api/tow/quote", {method: "POST", body: JSON.stringify(payload)}),
        towSearch: query => request("/api/tow/search", {method: "POST", body: JSON.stringify({query})}),
        updateMe: (payload) => request("/api/me", {
            method: "PATCH",
            body: JSON.stringify(payload)
        }),
        updatePassword: (payload) => request("/api/me/password", {
            method: "PATCH",
            body: JSON.stringify(payload)
        }),
        createReport: (payload, {key, onProgress} = {}) => request("/api/reports", {
            method: "POST",
            body: JSON.stringify(payload),
            headers: key ? {'Idempotency-Key': key} : undefined,
            onProgress
        }),
        createRequest: (payload) => request("/api/requests", {
            method: "POST",
            body: JSON.stringify(payload)
        }),
        myTrack: () => request("/api/me/track"),
        trackEvents: (kind, id) => request(`/api/me/track/${kind}/${encodeURIComponent(id)}`, {cache:'no-store'}),
        adminTrack: () => request("/api/admin/track"),
        adminUsers: () => request("/api/admin/users"),
        updateAdminUser: (id, payload) => request(`/api/admin/users/${encodeURIComponent(id)}`, {
            method: "PATCH",
            body: JSON.stringify(payload)
        }),
        updateAdminUserRole: (id, role) => request(`/api/admin/users/${encodeURIComponent(id)}/role`, {
            method: "PATCH",
            body: JSON.stringify({ role })
        }),
        blockUser: (id, reason) => request(`/api/admin/users/${encodeURIComponent(id)}/block`, {
            method: "POST",
            body: JSON.stringify({ reason })
        }),
        unblockUser: (id) => request(`/api/admin/users/${encodeURIComponent(id)}/unblock`, {
            method: "POST"
        }),
        updateItemStatus: (type, id, status) => request(`/api/admin/items/${type}/${encodeURIComponent(id)}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status })
        })
    };
})();
