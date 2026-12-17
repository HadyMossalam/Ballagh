(() => {
    const header = document.querySelector('.navbar, .site-header');
    if (!header) return;
    const t = key => BallaghPreferences.t(key);
    const preferences = header.querySelector('.preferences');
    const brand = header.querySelector('.brand');
    const row = document.createElement('div');
    row.className = 'ballagh-nav-row';
    const links = document.createElement('nav');
    links.className = 'ballagh-nav-links';
    links.id = 'ballagh-navigation';
    const account = document.createElement('div');
    account.className = 'ballagh-nav-account';
    row.dataset.userContent = '';
    const mobile = document.createElement('button');
    mobile.type = 'button';
    mobile.className = 'ballagh-nav-toggle';
    mobile.setAttribute('aria-controls', links.id);
    mobile.setAttribute('aria-expanded', 'false');
    mobile.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
    mobile.onclick = () => mobile.setAttribute('aria-expanded', String(mobile.getAttribute('aria-expanded') !== 'true'));
    function link(label, path) {
        const node = document.createElement('a');
        node.href = path;
        node.dataset.navLabel = label;
        node.textContent = t(label);
        return node;
    }
    const pages = [
        ['Home', 'index2.html'], ['Explore', 'explore.html'], ['Report Issue', 'report.html'],
        ['Roadside Help', 'help.html'], ['Track', 'track.html']
    ];
    const current = location.pathname.split('/').pop()?.toLowerCase();
    for (const [label, path] of pages) {
        const anchor = link(label, path);
        if (current === path || (!current && label === 'Home') || (current === 'incident.html' && label === 'Explore')) {
            anchor.setAttribute('aria-current', 'page');
        }
        links.append(anchor);
    }
    header.className = 'ballagh-nav';
    row.append(brand, mobile, links);
    if (preferences) row.append(preferences);
    row.append(account);
    header.replaceChildren(row);
    if (current !== 'auth.html') {
        const compact = document.createElement('nav');
        compact.className = 'ballagh-tab-bar';
        compact.setAttribute('aria-label', t('Main navigation'));
        const tabItems = [
            ['Home','index2.html','m3 11 9-8 9 8v9h-6v-6H9v6H3z'],
            ['Explore','explore.html','M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15'],
            ['Report','report.html','M12 5v14M5 12h14'],
            ['Track','track.html','M4 4h16v16H4zM8 9h8m-8 5h6m-6 3h4'],
            ['Profile','Profile.html','M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z']
        ];
        for (const [label, path, icon] of tabItems) {
            const tab = document.createElement('a');
            tab.href = path;
            tab.innerHTML = '<span class="ballagh-tab-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icon + '"/></svg></span>';
            const name = document.createElement('span');
            name.dataset.navLabel = label;
            name.textContent = t(label);
            tab.append(name);
            if (label === 'Report') tab.classList.add('ballagh-report-tab');
            if (path.toLowerCase() === current || (!current && label === 'Home') ||
                (current === 'incident.html' && label === 'Explore')) tab.setAttribute('aria-current', 'page');
            compact.append(tab);
        }
        row.classList.add('ballagh-nav-compact');
        document.body.classList.add('ballagh-tab-page');
        document.body.append(compact);
        document.addEventListener('ballagh-language', () => {
            compact.setAttribute('aria-label', t('Main navigation'));
            for (const label of compact.querySelectorAll('[data-nav-label]')) label.textContent = t(label.dataset.navLabel);
        });
    }

    function dropdown(label, content) {
        const details = document.createElement('details');
        details.className = 'ballagh-nav-dropdown';
        const toggle = document.createElement('summary');
        toggle.dataset.navAria = label;
        toggle.setAttribute('aria-label', t(label));
        const panel = document.createElement('div');
        panel.className = 'ballagh-nav-popover';
        toggle.append(content);
        details.append(toggle, panel);
        account.append(details);
        details.addEventListener('toggle', () => {
            if (details.open) for (const other of account.querySelectorAll('details[open]')) {
                if (other !== details) other.open = false;
            }
        });
        return {toggle, panel};
    }
    function closeMenus(restore = false) {
        for (const menu of account.querySelectorAll('details[open]')) {
            menu.open = false;
            if (restore) menu.querySelector('summary').focus();
        }
        mobile.setAttribute('aria-expanded', 'false');
    }
    document.addEventListener('click', e => { if (!header.contains(e.target)) closeMenus(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(true); });
    function label(node, key) { node.dataset.navLabel = key; node.textContent = t(key); }
    function renderNotifications(panel, records) {
        panel.replaceChildren();
        if (!records.length) {
            const empty = document.createElement('p');
            label(empty, 'No notifications');
            panel.append(empty);
            return;
        }
        for (const entry of records) {
            const item = document.createElement('p');
            const title = document.createElement('strong');
            title.textContent = t(entry.title);
            item.append(title, document.createElement('br'), entry.message);
            panel.append(item);
        }
    }
    BallaghSession.ready.then(async ({user, unavailable}) => {
        if (unavailable) {
            const retry = document.createElement('button');
            label(retry, 'Retry');
            retry.onclick = () => location.reload();
            account.append(retry);
        } else if (!user) {
            account.append(link('Sign in', 'auth.html'), link('Get Ballagh', 'index2.html#install'));
            const install = link('Get Ballagh', 'index2.html#install');
            install.className = 'ballagh-mobile-install';
            links.append(install);
        } else {
            const icon = document.createElement('span');
            icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg>';
            const notifications = dropdown('Notifications', icon);
            const avatar = document.createElement('span');
            avatar.className = 'ballagh-nav-avatar';
            avatar.textContent = Array.from(user.name.trim())[0]?.toLocaleUpperCase() || 'B';
            const profile = dropdown('My profile', avatar);
            const name = document.createElement('strong');
            name.textContent = user.name;
            const signOut = document.createElement('button');
            label(signOut, 'Sign out');
            const status = document.createElement('p');
            status.setAttribute('role', 'status');
            signOut.onclick = async () => {
                signOut.disabled = true;
                try { await ApiClient.logout(); location.assign('index2.html'); }
                catch { label(status, 'Could not sign out. Try again.'); signOut.disabled = false; }
            };
            profile.panel.append(name, link('My profile', 'Profile.html'), link('My reports', 'track.html?view=reports'),
                link('My assistance requests', 'track.html?view=requests'), link('Settings', 'Profile.html#nameForm'), signOut, status);
            const loading = document.createElement('p');
            label(loading, 'Loading notifications…');
            notifications.panel.append(loading);
            try {
                const data = await ApiClient.notifications();
                renderNotifications(notifications.panel, data.notifications);
                if (data.unread > 0) {
                    const badge = document.createElement('span');
                    badge.className = 'ballagh-nav-badge';
                    badge.textContent = String(data.unread);
                    notifications.toggle.append(badge);
                }
            } catch { label(loading, 'Notifications unavailable'); }
        }
    });
    function translate() {
        links.setAttribute('aria-label', t('Main navigation'));
        mobile.setAttribute('aria-label', t('Main navigation'));
        for (const node of row.querySelectorAll('[data-nav-label]')) node.textContent = t(node.dataset.navLabel);
        for (const node of row.querySelectorAll('[data-nav-aria]')) node.setAttribute('aria-label', t(node.dataset.navAria));
    }
    document.addEventListener('ballagh-language', translate);
    translate();
})();
