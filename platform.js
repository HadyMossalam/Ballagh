(() => {
    const native = window.Capacitor?.isNativePlatform?.() === true;
    const plugins = native ? window.Capacitor.Plugins : {};
    const state = {native, plugins, connected: navigator.onLine};
    window.BallaghPlatform = state;
    if (!native) return;
    const update = ({connected}) => {
        state.connected = connected;
        window.dispatchEvent(new Event('ballagh-network'));
    };
    plugins.Network?.getStatus().then(update).catch(() => {});
    plugins.Network?.addListener('networkStatusChange', update).catch(() => {});
    plugins.App?.addListener('appStateChange', ({isActive}) => {
        if (isActive) window.dispatchEvent(new Event('ballagh-foreground'));
    }).catch(() => {});
    plugins.SplashScreen?.hide().catch(() => {});
})();
