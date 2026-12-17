(() => {
    const root = document.documentElement;
    const system = matchMedia('(prefers-color-scheme: dark)');
    const languages = { en: 'English', arz: 'العربية المصرية', ar: 'العربية الفصحى', fr: 'Français', de: 'Deutsch', es: 'Español', it: 'Italiano' };
    const detectable = value => /^(ar-EG|arz)\b/i.test(value) ? 'arz' : value.split('-')[0].toLowerCase();
    const detected = (navigator.languages || [navigator.language]).map(detectable).find(key => Object.hasOwn(languages, key));
    let language = localStorage.getItem('ballagh-language');
    if (!Object.hasOwn(languages, language)) language = detected || 'en';
    let appearance = localStorage.getItem('ballagh-appearance') || 'system';
    if (!['light', 'dark', 'system'].includes(appearance)) appearance = 'system';
    let messages = {};
    let revision = 0;

    const updateTheme = () => {
        root.dataset.theme = appearance === 'system' ? (system.matches ? 'dark' : 'light') : appearance;
        root.style.colorScheme = root.dataset.theme;
    };
    const updateLanguage = () => {
        root.lang = language === 'arz' ? 'ar-EG' : language;
        root.dir = ['ar', 'arz'].includes(language) ? 'rtl' : 'ltr';
    };
    updateTheme();
    updateLanguage();
    system.addEventListener('change', updateTheme);

    window.BallaghPreferences = {
        languages,
        get language() { return language; },
        get appearance() { return appearance; },
        t: value => messages[value] || value,
        async setLanguage(value) {
            if (!Object.hasOwn(languages, value)) return;
            const request = ++revision;
            language = value;
            localStorage.setItem('ballagh-language', value);
            updateLanguage();
            try {
                const response = await fetch(new URL('locales/' + value + '.json', document.baseURI));
                if (!response.ok) throw Error(response.status);
                const dictionary = await response.json();
                if (request !== revision) return;
                messages = dictionary;
            } catch {
                if (request !== revision) return;
                messages = {};
            }
            document.dispatchEvent(new Event('ballagh-language'));
        },
        setAppearance(value) {
            if (!['light', 'dark', 'system'].includes(value)) return;
            appearance = value;
            localStorage.setItem('ballagh-appearance', value);
            updateTheme();
            document.dispatchEvent(new Event('ballagh-appearance'));
        }
    };
    document.addEventListener('DOMContentLoaded', () => BallaghPreferences.setLanguage(language));
})();
