(() => {
    const t = key => window.BallaghPreferences?.t(key) || key;
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone ||
        window.Capacitor?.isNativePlatform?.();
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let installPrompt;
    window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event; });
    window.addEventListener('appinstalled', hideInstall);
    function hideInstall() { document.documentElement.classList.add('ballagh-installed'); }
    if (standalone) hideInstall();

    const offline = document.createElement('p');
    offline.className = 'ballagh-connectivity';
    offline.setAttribute('role', 'status');
    document.body.prepend(offline);
    const network = () => {
        const connected = navigator.onLine && window.BallaghPlatform?.connected !== false;
        offline.textContent = connected ? '' : t('You’re offline. Your reports will sync when you’re connected.') +
            (document.querySelector('.geo-shell, #home-map, #map') ? ' ' + t('Map tiles may be unavailable offline.') : '');
        offline.hidden = connected;
    };
    for (const event of ['online','offline','ballagh-network']) window.addEventListener(event, network);
    document.addEventListener('ballagh-language', network);
    network();
    window.BallaghLoading = {
        skeleton(label) {
            const node = document.createElement('div');
            node.className = 'ballagh-skeleton';
            node.setAttribute('role', 'status');
            node.setAttribute('aria-label', t(label));
            for (let index = 0; index < 3; index++) {
                const bar = document.createElement('span');
                bar.setAttribute('aria-hidden', 'true');
                node.append(bar);
            }
            return node;
        }
    };

    if (['index2.html', 'index.html', 'track.html', 'report.html', ''].includes(location.pathname.split('/').pop())) {
        const status = document.createElement('section');
        status.className = 'wrap ballagh-queue';
        status.hidden = true;
        status.setAttribute('aria-label', t('Pending reports'));
        const message = document.createElement('p');
        message.setAttribute('role', 'status');
        const list = document.createElement('ul');
        const sync = document.createElement('button');
        sync.type = 'button';
        sync.className = 'quiet';
        status.append(message, list, sync);
        document.querySelector('main')?.before(status);
        if (!status.isConnected) document.body.append(status);
        let version = 0;
        let running = false;
        async function renderQueue() {
            const run = ++version;
            const store = window.BallaghReportDrafts;
            if (!store || typeof ApiClient === 'undefined' || !ApiClient.token()) { status.hidden = true; return; }
            let user;
            try { user = JSON.parse(localStorage.getItem('currentUser'))?.id; } catch { return; }
            if (!user) return;
            const [items, last] = await Promise.all([store.list(user), store.load(user, 'last-sync')]).catch(() => [[], null]);
            if (run !== version) return;
            status.hidden = !items.length && !last;
            message.textContent = t('Pending reports') + ': ' + items.length +
                (last ? ' · ' + t('Last synchronized') + ': ' + new Date(last.time).toLocaleString(document.documentElement.lang) : '');
            sync.hidden = !items.length;
            sync.disabled = running || !navigator.onLine || window.BallaghPlatform?.connected === false;
            sync.textContent = t(items.some(item => item.status === 'failed') ? 'Retry failed submissions' : 'Sync now');
            list.replaceChildren(...items.map(item => {
                const row = document.createElement('li');
                const label = item.status === 'uploading' ? 'Uploading…' : item.status === 'failed' ? 'Retry required' : 'Pending synchronization';
                row.textContent = t(item.payload.issue || 'Report') + ' · ' + t(label);
                if (item.error) row.append(' · ' + t(item.error));
                if (item.status !== 'uploading' && !running) {
                    const cancel = document.createElement('button');
                    cancel.type = 'button';
                    cancel.className = 'quiet';
                    cancel.textContent = t('Cancel');
                    cancel.onclick = async () => { await store.cancel(user, item.key); await renderQueue(); };
                    row.append(' ', cancel);
                    if (!item.attempts) {
                        const edit = document.createElement('button');
                        edit.type = 'button';
                        edit.className = 'quiet';
                        edit.textContent = t('Edit');
                        edit.onclick = async () => {
                            if (await store.cancel(user, item.key, true)) location.assign('report.html');
                            else message.textContent = t('Finish or delete your saved draft before editing this report.');
                        };
                        row.append(' ', edit);
                    }
                }
                return row;
            }));
            sync.onclick = async () => {
                if (running) return;
                running = true;
                sync.disabled = true;
                sync.setAttribute('aria-busy', 'true');
                try { await store.sync(user, true); }
                catch (error) { window.dispatchEvent(new CustomEvent('ballagh-report-failed', {detail: error.status})); }
                finally { running = false; sync.removeAttribute('aria-busy'); }
                await renderQueue();
            };
        }
        window.addEventListener('ballagh-report-failed', event => {
            if (!status.hidden) message.textContent = t(event.detail === 401 ? 'Sign in to finish synchronization.' : 'Could not synchronize reports. Try again.');
        });
        for (const event of ['online', 'offline', 'ballagh-network', 'ballagh-queue-change']) {
            window.addEventListener(event, renderQueue);
        }
        Promise.resolve(window.BallaghSession?.ready).then(renderQueue);
    }

    document.addEventListener('click', async event => {
        const button = event.target.closest('[data-install], a[href$="#install"]');
        if (!button || standalone || (button.matches('a') && !document.getElementById('install'))) return;
        event.preventDefault();
        if (installPrompt) {
            const prompt = installPrompt;
            installPrompt = undefined;
            try { await prompt.prompt(); return; } catch { /* Show browser steps below. */ }
        }
        const dialog = document.getElementById('ballagh-install-dialog') || document.createElement('dialog');
        if (!dialog.isConnected) {
            dialog.id = 'ballagh-install-dialog';
            dialog.className = 'ballagh-install-dialog';
            dialog.setAttribute('aria-labelledby','ballagh-install-title');
            document.body.append(dialog);
        }
        const title = document.createElement('h2');
        title.id = 'ballagh-install-title';
        title.textContent = t('Install Ballagh');
        const message = document.createElement('p');
        message.textContent = ios ? t('In Safari, open Share, choose Add to Home Screen, then tap Add.') :
            t('Open your browser menu and choose Install app or Add to Home Screen.');
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'quiet';
        close.textContent = t('Close');
        close.onclick = () => dialog.close();
        dialog.replaceChildren(title, message, close);
        if (!dialog.open) dialog.showModal();
    });

    if (window.visualViewport) {
        visualViewport.addEventListener('resize', () => {
            document.body.classList.toggle('ballagh-keyboard',
                innerHeight - visualViewport.height > 140 && /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName));
        });
    }
    if (!('serviceWorker' in navigator) || !isSecureContext || window.Capacitor?.isNativePlatform?.()) return;
    let requestedUpdate = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (requestedUpdate) location.reload(); });
    navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).then(registration => {
        function offerUpdate() {
            if (!registration.waiting || !navigator.serviceWorker.controller || document.getElementById('ballagh-update')) return;
            const banner = document.createElement('aside');
            banner.id = 'ballagh-update';
            banner.className = 'ballagh-update';
            const message = document.createElement('span');
            const update = document.createElement('button');
            update.type = 'button';
            update.className = 'button';
            const translate = () => {
                message.textContent = t('A Ballagh update is ready.');
                update.textContent = t('Update');
            };
            translate();
            document.addEventListener('ballagh-language', translate);
            update.onclick = () => {
                requestedUpdate = true;
                registration.waiting?.postMessage({type: 'BALLAGH_UPDATE'});
            };
            banner.append(message, update);
            document.body.append(banner);
        }
        offerUpdate();
        registration.addEventListener('updatefound', () => {
            registration.installing?.addEventListener('statechange', offerUpdate);
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && navigator.onLine) registration.update().catch(() => {});
        });
    }).catch(error => console.warn('Ballagh installation setup:', error.message));
})();
