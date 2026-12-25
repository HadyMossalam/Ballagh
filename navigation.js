(() => {
    const header = document.querySelector('.navbar, .site-header');
    if (!header || !window.BallaghPreferences) return;
    const prefs = BallaghPreferences;
    const t = key => prefs.t(key);
    const cleanPages = {
        'index2.html': '/', 'index.html': '/', 'explore.html': '/explore',
        'incident.html': '/incident', 'report.html': '/report', 'help.html': '/roadside',
        'track.html': '/track', 'Profile.html': '/profile', 'auth.html': '/sign-in',
        'support.html': '/support', 'policies.html': '/policies'
    };
    if (!window.BallaghPlatform?.native) {
        document.querySelectorAll('a[href]').forEach(anchor => {
            const old = anchor.getAttribute('href');
            const target = new URL(old, location.href);
            if (target.origin === location.origin && cleanPages[target.pathname.slice(1)]) {
                target.pathname = cleanPages[target.pathname.slice(1)];
                anchor.href = target.href;
            }
        });
    }
    const paths = {
        bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
        settings: 'M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
        user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0',
        globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c-3 3-3 15 0 18m0-18c3 3 3 15 0 18',
        sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
        moon: 'M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z',
        system: 'M3 4h18v14H3zM8 21h8m-4-3v3',
        help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9 9a3 3 0 1 1 5 2.2c-1.3 1-2 1.3-2 2.8m0 3h.01',
        exit: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m4-4 4-4-4-4m4 4H9',
        check: 'm5 12 4 4L19 6', close: 'M5 5l14 14M19 5 5 19',
        home: 'm3 11 9-8 9 8v9h-6v-6H9v6H3z',
        explore: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15m6-12v15',
        report: 'M12 5v14M5 12h14', track: 'M4 4h16v16H4zM8 9h8m-8 5h6'
    };
    const svg = key => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
    const make = (tag, cls, value) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (value !== undefined) node.textContent = value;
        return node;
    };
    const link = (key, href, icon) => {
        const node = make('a', 'ballagh-menu-link');
        node.href = !window.BallaghPlatform?.native && cleanPages[href] || href;
        node.dataset.navLabel = key;
        if (icon) node.innerHTML = svg(icon);
        node.append(make('span', '', t(key)));
        return node;
    };
    const brand = header.querySelector('.brand, .logo') || make('a', 'brand');
    brand.className = 'brand';
    brand.href = window.BallaghPlatform?.native ? 'index2.html' : '/';
    brand.dir = 'ltr';
    brand.innerHTML = '<span lang="en">Ballagh</span><span lang="ar">بلّغ</span>';
    const row = make('div', 'ballagh-nav-row');
    const links = make('nav', 'ballagh-nav-links');
    const cleanToFile = Object.fromEntries(Object.entries(cleanPages).map(([file, route]) => [route, file]));
    cleanToFile['/'] = 'index2.html';
    const current = (cleanToFile[location.pathname] || location.pathname.split('/').pop() || 'index2.html').toLowerCase();
    const pages = [
        ['Home', 'index2.html'], ['Explore', 'explore.html'], ['Report Issue', 'report.html'],
        ['Roadside Help', 'help.html'], ['Track', 'track.html']
    ];
    for (const [key, href] of pages) {
        const item = link(key, href);
        if (current === href.toLowerCase() || (current === 'incident.html' && href === 'explore.html')) item.setAttribute('aria-current', 'page');
        links.append(item);
    }
    const account = make('div', 'ballagh-nav-account');
    row.append(brand, links, account);
    header.className = 'ballagh-nav';
    header.replaceChildren(row);
    const tab = make('nav', 'ballagh-tab-bar');
    if (current !== 'auth.html') {
        for (const [key, href, icon] of [
            ['Home','index2.html','home'], ['Explore','explore.html','explore'],
            ['Report','report.html','report'], ['Track','track.html','track'], ['Profile','Profile.html','user']
        ]) {
            const item = link(key, href, icon);
            if (key === 'Report') item.classList.add('ballagh-report-tab');
            if (current === href.toLowerCase() || (current === 'incident.html' && key === 'Explore')) item.setAttribute('aria-current', 'page');
            tab.append(item);
        }
        document.body.classList.add('ballagh-tab-page');
        document.body.append(tab);
    }
    const backdrop = make('div', 'ballagh-menu-backdrop');
    backdrop.hidden = true;
    const menu = make('section', 'ballagh-account-menu');
    menu.id = 'ballagh-account-menu';
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-modal', 'false');
    menu.hidden = true;
    document.body.append(backdrop, menu);
    let trigger = null, previousFocus = null;
    const close = () => {
        if (menu.hidden) return;
        menu.hidden = true;
        backdrop.hidden = true;
        document.body.classList.remove('ballagh-menu-open');
        trigger?.setAttribute('aria-expanded', 'false');
        previousFocus?.focus();
    };
    const open = button => {
        if (!menu.hidden) {
            const same = trigger === button;
            close();
            if (same) return;
        }
        previousFocus = document.activeElement;
        trigger = button;
        menu.hidden = false;
        backdrop.hidden = false;
        document.body.classList.add('ballagh-menu-open');
        button.setAttribute('aria-expanded', 'true');
        menu.querySelector('button, a')?.focus();
    };
    backdrop.addEventListener('click', close);
    document.addEventListener('pointerdown', event => {
        if (!menu.hidden && !menu.contains(event.target) && !account.contains(event.target)) close();
    });
    document.addEventListener('keydown', event => {
        if (menu.hidden) return;
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        if (event.key === 'Tab' && matchMedia('(max-width: 760px)').matches) {
            const focusable = [...menu.querySelectorAll('button:not(:disabled), a[href]')];
            const first = focusable[0], last = focusable.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
    });
    function button(cls, icon, label) {
        const node = make('button', cls);
        node.type = 'button';
        node.innerHTML = svg(icon);
        node.setAttribute('aria-label', t(label));
        node.dataset.navAria = label;
        return node;
    }
    function optionGroup(title, choices, value, setValue) {
        const group = make('fieldset', 'ballagh-menu-options');
        const legend = make('legend', '', t(title));
        legend.dataset.navLabel = title;
        group.append(legend);
        for (const [code, label, icon] of choices) {
            const item = button('ballagh-menu-option', icon, label);
            item.dataset.navOption = label;
            item.dataset.value = code;
            item.setAttribute('aria-pressed', String(value === code));
            if (title === 'Language') item.lang = code === 'arz' ? 'ar-EG' : code;
            item.append(make('span', 'ballagh-option-name', label), make('span', 'ballagh-option-check'));
            item.querySelector('.ballagh-option-check').innerHTML = svg('check');
            item.addEventListener('click', () => {
                setValue(code);
                for (const peer of group.querySelectorAll('[data-value]')) peer.setAttribute('aria-pressed', String(peer === item));
            });
            group.append(item);
        }
        return group;
    }
    function renderMenu(user) {
        menu.replaceChildren();
        const heading = make('div', 'ballagh-menu-heading');
        if (user) {
            heading.append(make('span', 'ballagh-nav-avatar', Array.from(user.name?.trim() || 'B')[0].toLocaleUpperCase()));
            heading.append(make('strong', '', user.name || 'Ballagh'));
        } else {
            const title = make('strong', '', t('Settings'));
            title.dataset.navText = 'Settings';
            heading.append(title);
        }
        const dismiss = button('ballagh-menu-dismiss', 'close', 'Close');
        dismiss.addEventListener('click', close);
        heading.append(dismiss);
        menu.append(heading);
        if (user) menu.append(link('My Profile', 'Profile.html', 'user'));
        menu.append(optionGroup('Language', [
            ['en','English','globe'], ['ar','العربية','globe'], ['arz','المصري','globe'],
            ['fr','Français','globe'], ['de','Deutsch','globe'], ['it','Italiano','globe'], ['es','Español','globe']
        ], prefs.language, value => prefs.setLanguage(value)));
        menu.append(optionGroup('Appearance', [
            ['light','Light','sun'], ['dark','Dark','moon'], ['system','System','system']
        ], prefs.appearance, value => prefs.setAppearance(value)));
        if (user) menu.append(link('Help & Support', 'support.html', 'help'));
        if (!user) menu.append(link('Sign in', 'auth.html', 'user'));
        else {
            const signOut = button('ballagh-menu-signout', 'exit', 'Sign out');
            const signOutText = make('span', '', t('Sign out'));
            signOutText.dataset.navText = 'Sign out';
            signOut.append(signOutText);
            const status = make('p', 'ballagh-menu-status');
            status.setAttribute('role', 'status');
            signOut.addEventListener('click', async () => {
                signOut.disabled = true;
                try { await ApiClient.logout(); location.assign('index2.html'); }
                catch { status.textContent = t('Could not sign out. Try again.'); signOut.disabled = false; }
            });
            menu.append(signOut, status);
        }
        translate();
    }
    const guest = () => {
        account.replaceChildren();
        const settings = button('ballagh-icon-button', 'settings', 'Settings');
        settings.setAttribute('aria-controls', menu.id);
        settings.setAttribute('aria-expanded', 'false');
        settings.addEventListener('click', () => open(settings));
        account.append(settings);
        renderMenu(null);
    };
    guest();
    const session = window.BallaghSession?.ready || Promise.resolve({user: null});
    session.then(async ({user}) => {
        if (!user) return;
        account.replaceChildren();
        const bell = button('ballagh-icon-button', 'bell', 'Notifications');
        bell.setAttribute('aria-controls', menu.id);
        bell.setAttribute('aria-expanded', 'false');
        let notifications = null;
        const showNotifications = () => {
            menu.replaceChildren();
            const heading = make('div', 'ballagh-menu-heading');
            const title = make('strong', '', t('Notifications'));
            title.dataset.navText = 'Notifications';
            const dismiss = button('ballagh-menu-dismiss', 'close', 'Close');
            dismiss.addEventListener('click', close);
            heading.append(title, dismiss);
            menu.append(heading);
            if (notifications?.length) {
                for (const entry of notifications) {
                    const item = make('p', 'ballagh-notification');
                    item.append(make('strong', '', t(entry.title)), make('span', '', entry.message));
                    menu.append(item);
                }
            } else menu.append(make('p', 'ballagh-notification', t(notifications ? 'No notifications' : 'Notifications unavailable')));
            translate();
        };
        bell.addEventListener('click', () => { showNotifications(); open(bell); });
        const avatar = button('ballagh-icon-button ballagh-avatar-button', 'user', 'My Profile');
        avatar.innerHTML = '';
        avatar.append(make('span', 'ballagh-nav-avatar', Array.from(user.name?.trim() || 'B')[0].toLocaleUpperCase()));
        avatar.setAttribute('aria-controls', menu.id);
        avatar.setAttribute('aria-expanded', 'false');
        avatar.addEventListener('click', () => { renderMenu(user); open(avatar); });
        account.append(bell, avatar);
        renderMenu(user);
        try {
            const data = await ApiClient.notifications();
            notifications = data.notifications || [];
            if (data.unread > 0) bell.append(make('span', 'ballagh-nav-badge', String(data.unread)));
        } catch { /* Keep header usable when notifications are unavailable. */ }
    });
    function translate() {
        links.setAttribute('aria-label', t('Main navigation'));
        tab.setAttribute('aria-label', t('Main navigation'));
        menu.setAttribute('aria-label', t('Settings'));
        for (const item of document.querySelectorAll('.ballagh-nav [data-nav-label], .ballagh-tab-bar [data-nav-label], .ballagh-account-menu [data-nav-label]')) {
            if (item.tagName === 'LEGEND') item.textContent = t(item.dataset.navLabel);
            else item.querySelector('span:last-child').textContent = t(item.dataset.navLabel);
        }
        for (const item of document.querySelectorAll('[data-nav-aria]')) item.setAttribute('aria-label', t(item.dataset.navAria));
        for (const item of menu.querySelectorAll('[data-nav-text]')) item.textContent = t(item.dataset.navText);
        for (const item of menu.querySelectorAll('[data-nav-option]')) {
            if (['Light','Dark','System'].includes(item.dataset.navOption)) item.querySelector('.ballagh-option-name').textContent = t(item.dataset.navOption);
        }
        for (const item of menu.querySelectorAll('.ballagh-menu-options')) {
            const selected = item.querySelector(`[data-value="${item.querySelector('legend').dataset.navLabel === 'Language' ? prefs.language : prefs.appearance}"]`);
            for (const choice of item.querySelectorAll('[data-value]')) choice.setAttribute('aria-pressed', String(choice === selected));
        }
    }
    document.addEventListener('ballagh-language', translate);
    document.addEventListener('ballagh-appearance', translate);
    translate();
})();
