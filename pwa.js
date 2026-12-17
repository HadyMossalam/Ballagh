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
        offline.textContent = connected ? '' : t('You’re offline');
        offline.hidden = connected;
    };
    for (const event of ['online','offline','ballagh-network']) window.addEventListener(event, network);
    document.addEventListener('ballagh-language', network);
    network();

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
