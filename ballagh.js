(() => {
    const fonts = document.createElement('link');
    fonts.rel = 'stylesheet';
    fonts.media = 'print';
    fonts.href = 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap';
    fonts.addEventListener('load', () => { fonts.media = 'all'; });
    document.head.append(fonts);
    const translations = new Map(Object.entries({
        'Home': 'الرئيسية', 'Report Issue': 'بلّغ عن مشكلة', 'Roadside Help': 'مساعدة على الطريق',
        'Track': 'المتابعة', 'Profile': 'الحساب', 'Login': 'تسجيل الدخول', 'Logout': 'تسجيل الخروج',
        'Register': 'إنشاء حساب', 'Welcome Back': 'أهلًا بيك', 'Create Account': 'إنشاء حساب',
        'Report City Issue': 'بلّغ عن مشكلة في الشارع', 'Select Assistance Service': 'اختار نوع المساعدة',
        'Road Issues': 'مشاكل الطريق', 'Garbage': 'القمامة', 'Lighting': 'إنارة الشوارع',
        'Traffic Signals': 'إشارات المرور', 'Flooding / Water Leakage': 'تجمّع مياه أو تسريب', 'Public Safety': 'السلامة العامة',
        'Battery Jump Start': 'تشغيل البطارية', 'Battery Delivery + Installation': 'توصيل وتركيب بطارية',
        'Tow Truck Service': 'ونش', 'Fuel Delivery': 'توصيل بنزين', 'Tyre Replacement': 'تغيير إطار',
        'Enter Your Details': 'بياناتك', 'Your Name': 'اسمك', 'Full Name': 'الاسم بالكامل', 'Phone Number': 'رقم الموبايل',
        'National ID': 'الرقم القومي', 'Your Address': 'عنوانك', 'Description': 'وصف المشكلة',
        'Add Image or Video': 'أضف صورة أو فيديو', 'Open Photos / Gallery': 'اختار من الصور', 'Open Camera': 'افتح الكاميرا',
        'Select Location': 'حدّد الموقع', 'Select Location from Map': 'حدّد المكان على الخريطة',
        'Use My Location': 'استخدم موقعي', 'Submit Report': 'إرسال البلاغ', 'Submit': 'إرسال',
        'Select Payment Method': 'اختار طريقة الدفع', 'Pay Now': 'ادفع الآن',
        'Card Number': 'رقم البطاقة', 'Card Holder Name': 'اسم صاحب البطاقة',
        'Reports & Roadside Requests': 'البلاغات وطلبات المساعدة', 'My Reports & Requests': 'بلاغاتي وطلباتي',
        'User Page': 'طلباتي', 'Admin Page': 'لوحة الإدارة', 'Admin Parts': 'أقسام الإدارة', 'Roadside Requests': 'طلبات المساعدة',
        'Basic Data': 'البيانات الأساسية', 'Change Name': 'تغيير الاسم', 'New Name': 'الاسم الجديد', 'Save Name': 'حفظ الاسم',
        'Change Email': 'تغيير البريد الإلكتروني', 'New Email': 'البريد الإلكتروني الجديد', 'Save Email': 'حفظ البريد الإلكتروني',
        'Change Password': 'تغيير كلمة المرور', 'Current Password': 'كلمة المرور الحالية', 'New Password': 'كلمة المرور الجديدة',
        'Confirm Password': 'تأكيد كلمة المرور', 'Confirm New Password': 'تأكيد كلمة المرور الجديدة', 'Save Password': 'حفظ كلمة المرور',
        'Website Users': 'مستخدمو بلاغ', 'Email': 'البريد الإلكتروني', 'Password': 'كلمة المرور'
    }));
    const preferences = window.BallaghPreferences;
    const originals = new Map();
    const bilingual = [...document.querySelectorAll('[data-ar]')].map(node => [node, node.innerHTML]);
    const navbar = document.querySelector('.navbar');

    if (navbar) {
        const logo = navbar.querySelector('.logo');
        if (logo) {
            const brand = document.createElement('a');
            brand.className = 'brand';
            brand.href = 'index2.html';
            brand.innerHTML = 'Ballagh <span lang="ar">بلاغ</span>';
            logo.replaceWith(brand);
        }
        const current = [...navbar.querySelectorAll('nav a')].find(link => link.pathname === location.pathname);
        current?.setAttribute('aria-current', 'page');
    }
    const navigation = (navbar || document.querySelector('.site-header'))?.querySelector('nav');
    if (navigation && !navigation.querySelector('[href="explore.html"]')) {
        const explore = document.createElement('a');
        explore.href = 'explore.html';
        explore.textContent = 'Explore';
        navigation.append(explore);
    }
    const header = navbar || document.querySelector('.site-header');
    const brandMarkup = '<span lang="en">Ballagh</span><span lang="ar">بلاغ</span>';
    function footer() {
        if (!document.body) return null;
        const old = document.querySelector('footer');
        const root = document.createElement('footer');
        root.className = 'site-footer';
        const link = (href, label) => `<a href="${href}" data-i18n>${label}</a>`;
        root.innerHTML = `<div class="wrap footer-inner"><div class="footer-main">
            <div class="footer-brand"><a class="brand" href="index2.html">Ballagh <span lang="ar">بلاغ</span></a>
                <strong data-i18n>Better streets. Safer journeys. Together.</strong>
                <p data-i18n>Report street issues, explore your city and request roadside help.</p></div>
            <div class="footer-links"><h2 data-i18n>Services</h2>
                ${link('report.html', 'Report an issue')}${link('help.html', 'Roadside assistance')}
                ${link('explore.html', 'Explore nearby')}${link('track.html', 'Track a report')}</div>
            <div class="footer-links"><h2 data-i18n>About Ballagh</h2>
                ${link('index2.html#community', 'About us')}${link('index2.html#how', 'How it works')}
                ${link('index2.html#community', 'Our mission')}${link('index2.html#install', 'Get Ballagh')}</div>
            <div class="footer-links"><h2 data-i18n>Help & Support</h2>
                ${link('support.html', 'Help center')}${link('support.html#contact', 'Contact us')}
                ${link('support.html#faq', 'Frequently asked questions')}${link('support.html#feedback', 'Send feedback')}</div>
            <div class="footer-app"><h2 data-i18n>Get the app</h2><p data-i18n>Add Ballagh to your home screen for quick access.</p>
                <button class="button" type="button" data-install aria-controls="footer-install-help" aria-expanded="false" data-i18n>Install Ballagh</button>
                <p id="footer-install-help" hidden data-i18n>On iPhone, open Ballagh in Safari and choose Share → Add to Home Screen. In other browsers, look for Install app or Add to Home Screen in the browser menu.</p>
            </div></div><div class="footer-bottom"><span>© <span data-current-year></span> Ballagh</span>
                <div>${link('policies.html#privacy', 'Privacy Policy')}${link('policies.html#terms', 'Terms of Use')}
                ${link('policies.html#accessibility', 'Accessibility')}</div></div></div>`;
        root.querySelector('[data-current-year]').textContent = new Date().getFullYear();
        if (old) old.replaceWith(root);
        else document.body.append(root);
        return root;
    }
    const sharedFooter = document.body.classList.contains('auth-page') ? null : footer();
    for (const brand of document.querySelectorAll(':is(.navbar, .site-header, .site-footer) a.brand')) {
        brand.href = 'index2.html';
        brand.dir = 'ltr';
        brand.innerHTML = brandMarkup;
    }
    const currentYear = document.querySelector('[data-current-year]');
    if (currentYear) currentYear.textContent = new Date().getFullYear();
    document.querySelectorAll('[data-language]').forEach(button => button.remove());
    const preferenceControls = [];
    const icons = {
        globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-3 3-3 15 0 18m0-18c3 3 3 15 0 18"/>',
        chevron: '<path d="m6 9 6 6 6-6"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
        moon: '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"/>',
        check: '<path d="m5 12 4 4L19 6"/>'
    };
    const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
    let openControl = null;
    function closeControl(restoreFocus = false) {
        if (!openControl) return;
        const {trigger, panel} = openControl;
        panel.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) trigger.focus();
        openControl = null;
    }
    document.addEventListener('pointerdown', event => {
        if (openControl && !openControl.group.contains(event.target)) closeControl();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && openControl) {
            event.preventDefault();
            closeControl(true);
        }
    });
    function controls(target) {
        if (!target) return;
        const group = document.createElement('div');
        group.className = 'preferences';
        const pair = [];
        for (const kind of ['language']) {
            const control = document.createElement('div');
            control.className = 'preference-control';
            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.className = 'preference-trigger';
            trigger.setAttribute('aria-haspopup', 'true');
            trigger.setAttribute('aria-expanded', 'false');
            const panel = document.createElement('div');
            panel.className = 'preference-popover ' + kind + '-popover';
            panel.id = 'ballagh-' + kind + '-' + preferenceControls.length + '-' + pair.length;
            panel.hidden = true;
            trigger.setAttribute('aria-controls', panel.id);
            const heading = document.createElement('h2');
            heading.className = 'preference-heading';
            panel.append(heading);
            const options = document.createElement('div');
            options.className = 'preference-options';
            const entries = Object.entries(preferences.languages);
            for (const [value, name] of entries) {
                const option = document.createElement('button');
                option.type = 'button';
                option.className = 'preference-option';
                option.dataset.value = value;
                option.setAttribute('aria-pressed', 'false');
                if (kind === 'language') {
                    option.lang = value === 'arz' ? 'ar-EG' : value;
                    option.innerHTML = `<span class="option-name"></span>${svg('check')}`;
                    option.querySelector('.option-name').textContent = name;
                }
                option.addEventListener('click', () => {
                    preferences.setLanguage(value);
                    closeControl(true);
                });
                options.append(option);
            }
            panel.append(options);
            trigger.addEventListener('click', () => {
                const wasOpen = openControl?.trigger === trigger;
                closeControl();
                if (wasOpen) return;
                panel.hidden = false;
                trigger.setAttribute('aria-expanded', 'true');
                openControl = {group: control, trigger, panel};
                panel.querySelector('[aria-pressed="true"]')?.focus();
            });
            control.addEventListener('keydown', event => {
                if (panel.hidden || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const buttons = [...options.querySelectorAll('button')];
                const index = buttons.indexOf(document.activeElement);
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
                    : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
                buttons[next].focus();
            });
            control.append(trigger, panel);
            group.append(control);
            pair.push({kind, trigger, panel, heading, options});
        }
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'theme-toggle';
        toggle.addEventListener('click', () => preferences.setAppearance(
            document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
        ));
        group.append(toggle);
        target.append(group);
        preferenceControls.push(...pair);
        themeToggles.push(toggle);
    }
    const themeToggles = [];
    if (!document.querySelector('script[src*="navigation.js"]')) controls(header);

    const auth = document.querySelector('.auth-wrapper .container');
    const serviceIcons = document.querySelectorAll('.services .service-card');
    const reportIcons = [
        'M7 3 3 21m14-18 4 18M12 4v3m0 3v4m0 3v4',
        'M4 6h16m-2 0-1 14H7L6 6m3 0V3h6v3',
        'M9 18h6m-5 3h4M8 14a6 6 0 1 1 8 0v2H8Z',
        'M8 2h8v20H8Zm4 4h.01M12 12h.01m0 6h.01',
        'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Z',
        'M12 8v4m0 4h.01M12 3 2 20h20Z',
        'M4 5h7v6h8v8H4Z',
        'M4 7h16M4 12h16M4 17h16M7 4v16m5-16v16m5-16v16',
        'M5 21V8l7-5 7 5v13M9 21v-7h6v7',
        'M4 5h16v12h-9l-4 4v-4H4Zm4 6h.01m4 0h.01m4 0h.01'
    ];
    const roadsideIcons = [
        'm13 2-8 12h6l-1 8 9-12h-6Z',
        'M2 7h18v10H2Zm18 3h2v4h-2M6 12h4m-2-2v4m5-2h4',
        'M3 16V5h12v11H3Zm12-7h4l3 4v3h-7M8 16a2 2 0 1 1-4 0m16 0a2 2 0 1 1-4 0',
        'M4 21V4h10v17M4 10h10m0 5h3v3a2 2 0 0 0 4 0V8l-3-3M2 21h14',
        'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-6 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'
    ];
    const servicePaths = document.querySelector('.report-page') ? reportIcons : roadsideIcons;
    serviceIcons.forEach((card, index) => {
        const icon = card.querySelector('.icon');
        if (icon && servicePaths[index]) {
            icon.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${servicePaths[index]}"/></svg>`;
        }
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.addEventListener('keydown', event => {
            if (event.target !== card || !['Enter', ' '].includes(event.key)) return;
            event.preventDefault();
            card.click();
        });
    });
    for (const label of document.querySelectorAll('.input-box label:not([for])')) {
        const field = label.parentElement.querySelector('input[id], textarea[id]');
        if (field) label.htmlFor = field.id;
    }
    for (const option of document.querySelectorAll('.dropdown-item')) {
        option.dataset.value = option.textContent.trim();
    }
    if (auth && !document.getElementById('authMobileSwitch')) {
        const modes = document.createElement('div');
        modes.className = 'auth-mode';
        for (const [id, label, signup] of [['signInOverlayBtn', 'Login', false], ['signUpOverlayBtn', 'Register', true]]) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'quiet';
            button.textContent = label;
            button.addEventListener('click', () => {
                document.getElementById(id)?.click();
                auth.querySelector(signup ? '#registerForm input' : '#loginForm input')?.focus();
            });
            modes.append(button);
        }
        auth.append(modes);
    }

    function applyLanguage() {
        const arabic = document.documentElement.dir === 'rtl';
        bilingual.forEach(([node, english]) => {
            const translated = preferences.t(english);
            node.innerHTML = translated !== english ? translated : preferences.language === 'arz' ? node.dataset.ar : english;
        });
        for (const element of document.querySelectorAll('nav a, h1, h2, h3, label, button, input[placeholder], textarea[placeholder], [data-i18n]')) {
            if (element.closest('[data-ar], .preferences, [data-user-content]')) continue;
            for (const node of element.childNodes) {
                if (node.nodeType !== Node.TEXT_NODE) continue;
                const baseline = originals.get(node) ?? node.textContent;
                const key = baseline.trim();
                if (!key) continue;
                const shared = preferences.t(key);
                const translated = shared !== key ? shared : arabic ? translations.get(key) || key : key;
                originals.set(node, baseline);
                node.textContent = translated;
            }
            if (element.placeholder) {
                const english = element.dataset.originalPlaceholder ?? element.placeholder;
                element.dataset.originalPlaceholder = english;
                element.placeholder = preferences.t(english);
                if (element.hasAttribute('aria-label')) element.setAttribute('aria-label', element.placeholder);
                if (!element.labels?.length) element.setAttribute('aria-label', element.placeholder);
            }
        }
        for (const {kind, trigger, heading, options} of preferenceControls) {
            const isLanguage = kind === 'language';
            const label = preferences.t(isLanguage ? 'Language' : 'Appearance');
            const value = isLanguage ? preferences.language : preferences.appearance;
            heading.textContent = label;
            trigger.setAttribute('aria-label', isLanguage ? label + ': ' + preferences.languages[value] : label + ': ' + preferences.t(value[0].toUpperCase() + value.slice(1)));
            trigger.innerHTML = isLanguage
                ? `${svg('globe')}<span>${value === 'arz' ? 'EG' : value.toUpperCase()}</span>${svg('chevron')}`
                : svg(value === 'light' ? 'sun' : value === 'dark' ? 'moon' : 'monitor');
            for (const option of options.querySelectorAll('button')) {
                const active = option.dataset.value === value;
                option.setAttribute('aria-pressed', String(active));
                if (!isLanguage) {
                    const name = option.dataset.value;
                    option.querySelector('.option-name').textContent = preferences.t(name[0].toUpperCase() + name.slice(1));
                }
            }
        }
        for (const toggle of themeToggles) {
            const dark = document.documentElement.dataset.theme === 'dark';
            const action = preferences.t(dark ? 'Light' : 'Dark');
            toggle.setAttribute('aria-label', action);
            toggle.title = action;
            toggle.innerHTML = svg(dark ? 'moon' : 'sun');
        }
    }

    document.addEventListener('ballagh-language', applyLanguage);
    document.addEventListener('ballagh-appearance', applyLanguage);
    applyLanguage();
    document.addEventListener('DOMContentLoaded', applyLanguage);

    const city = document.querySelector('.community-city');
    if (city) {
        const motion = matchMedia('(prefers-reduced-motion: reduce)');
        const updateMotion = () => {
            city.classList.toggle('city-ready', !motion.matches);
        };
        const updateVisibility = () => {
            const bounds = city.getBoundingClientRect();
            city.classList.toggle('city-visible', bounds.bottom > 0 && bounds.top < innerHeight &&
                bounds.right > 0 && bounds.left < innerWidth);
        };
        updateMotion();
        motion.addEventListener('change', updateMotion);
        addEventListener('scroll', updateVisibility, {passive: true});
        addEventListener('resize', updateVisibility);
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(([entry]) => {
                city.classList.toggle('city-visible', entry.isIntersecting);
            }).observe(city);
        }
        window.addEventListener('pageshow', () => requestAnimationFrame(() => {
            updateMotion();
            updateVisibility();
        }));
    }

})();
