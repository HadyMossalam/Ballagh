(() => {
    const t = key => window.BallaghPreferences?.t(key) || key;
    const messages = {
        insecure: 'Location requires HTTPS or localhost. You can select a point on the map.',
        unsupported: 'Your browser does not support location. Search or move the map.',
        1: 'Allow location in your browser and device settings, then try again.',
        2: 'Location unavailable. Try again or select a point on the map.',
        3: 'Location request timed out. Try again or select a point on the map.'
    };
    const loading = 'Finding your location…';
    let pending;
    let request;

    function cancel() {
        request?.abort();
    }

    function locationProvider() {
        const platform = window.BallaghPlatform;
        if (!platform?.native) return navigator.geolocation;
        const native = platform.plugins.Geolocation;
        if (!native) return null;
        const errorCode = failure => ({
            'OS-PLUG-GLOC-0003': 1, 'OS-PLUG-GLOC-0009': 1, 'OS-PLUG-GLOC-0010': 3
        })[failure?.code] || 2;
        return {
            watchPosition(success, failure, options) {
                return native.watchPosition(options, (position, error) => {
                    if (error) failure({code: errorCode(error)});
                    else if (position) success(position);
                }).catch(error => { throw {code: errorCode(error)}; });
            },
            clearWatch(id) { native.clearWatch({id}).catch(() => {}); }
        };
    }

    function sample(geolocation, options, signal) {
        return new Promise((resolve, reject) => {
            let watchId;
            let finished = false;
            const finish = (callback, value) => {
                if (finished) return;
                finished = true;
                clearTimeout(deadline);
                signal.removeEventListener('abort', abort);
                if (watchId !== undefined) geolocation.clearWatch(watchId);
                callback(value);
            };
            const abort = () => finish(reject, signal.reason);
            // Native timeouts can exclude time spent waiting for user consent.
            const deadline = setTimeout(() => finish(reject, {code: 3}), options.timeout);
            if (signal.aborted) return abort();
            signal.addEventListener('abort', abort, {once: true});
            try {
                const watch = geolocation.watchPosition(
                    ({coords}) => finish(resolve, coords),
                    error => finish(reject, error),
                    options
                );
                Promise.resolve(watch).then(id => {
                    watchId = id;
                    if (finished) geolocation.clearWatch(id);
                }, error => finish(reject, error));
            } catch (error) {
                finish(reject, error);
            }
        });
    }

    function find() {
        if (pending && !request.signal.aborted) return pending;
        if (!window.isSecureContext && !window.BallaghPlatform?.native) return Promise.reject(messages.insecure);
        const geolocation = locationProvider();
        if (!geolocation?.watchPosition || !geolocation.clearWatch) return Promise.reject(messages.unsupported);
        const policy = document.permissionsPolicy ?? document.featurePolicy;
        if (!window.BallaghPlatform?.native && policy && !policy.allowsFeature('geolocation')) return Promise.reject(messages[1]);
        const controller = new AbortController();
        const {signal} = controller;
        request = controller;
        const deadline = performance.now() + 12000;
        const refine = () => {
            const remaining = deadline - performance.now();
            if (remaining < 750) return Promise.reject({code: 3});
            return sample(geolocation, {enableHighAccuracy: true, timeout: Math.min(5500, remaining), maximumAge: 0}, signal);
        };
        pending = sample(geolocation, {enableHighAccuracy: false, timeout: 12000, maximumAge: 60000}, signal)
            .then(async initial => {
                if (!(initial.accuracy > 1500)) return initial;
                try {
                    const better = await refine();
                    return better.accuracy < initial.accuracy ? better : initial;
                } catch (error) {
                    if (signal.aborted || error.code === 1) throw error;
                    return initial;
                }
            }, error => {
                if (signal.aborted || error.code !== 2) throw error;
                return refine();
            })
            .then(coords => {
                if (signal.aborted) throw signal.reason;
                if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude) ||
                    Math.abs(coords.latitude) > 90 || Math.abs(coords.longitude) > 180 ||
                    !Number.isFinite(coords.accuracy) || coords.accuracy < 0) throw {code: 2};
                return coords;
            })
            .catch(error => { throw signal.aborted ? signal.reason : (messages[error.code] || messages[2]); })
            .finally(() => {
                if (request !== controller) return;
                pending = request = undefined;
            });
        return pending;
    }
    window.addEventListener('pagehide', cancel);

    const center = [30.0444, 31.2357];
    const motion = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const zoom = meters => meters <= 100 ? 16 : meters <= 350 ? 15 : meters <= 1000 ? 14 : meters <= 3000 ? 12 : 10;
    const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5m13 0H22"/></svg>';

    function outline(map, point, meters) {
        if (!Number.isFinite(meters) || meters < 0) return;
        return L.circle(point, {className: 'geo-accuracy', radius: meters, color: '#1468dc',
            fillColor: '#1468dc', weight: 1, interactive: false}).addTo(map);
    }

    function deviceMarker(map, point) {
        return L.marker(point, {interactive: false, keyboard: false, icon: L.divIcon({
            className: 'geo-device', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11]
        })}).addTo(map);
    }

    function button(symbol, label, action) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'geo-control';
        node.innerHTML = symbol;
        const translate = () => { node.title = t(label); node.setAttribute('aria-label', t(label)); };
        translate();
        document.addEventListener('ballagh-language', translate);
        node.addEventListener('click', action);
        return node;
    }

    function controls(map, shell, buttons) {
        const node = map.getContainer();
        const resize = () => map.invalidateSize({pan: false, debounceMoveend: true});
        const expand = button('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/></svg>', 'Expand map', () => {
            const expanded = shell.classList.toggle('geo-expanded');
            expand.setAttribute('aria-expanded', String(expanded));
            document.body.classList.toggle('geo-map-open', expanded);
            requestAnimationFrame(resize);
        });
        expand.setAttribute('aria-expanded', 'false');
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && shell.classList.contains('geo-expanded')) {
                expand.click();
                expand.focus();
            }
        });
        const control = L.control({position: 'topright'});
        control.onAdd = () => {
            const root = L.DomUtil.create('div', 'geo-controls');
            root.append(...buttons, expand);
            L.DomEvent.disableClickPropagation(root);
            L.DomEvent.disableScrollPropagation(root);
            return root;
        };
        control.addTo(map);
        new ResizeObserver(resize).observe(node);
    }

    async function address(point, signal = AbortSignal.timeout(8500)) {
        const options = {
            method: 'POST', signal,
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({lat: Number(point.lat.toFixed(4)), lng: Number(point.lng.toFixed(4))})
        };
        try {
            const {address} = await ApiClient.request('/api/tow/reverse', options).catch(async failure => {
                if (failure.status !== 429 || signal.aborted) throw failure;
                await new Promise(resolve => setTimeout(resolve, 1500));
                return ApiClient.request('/api/tow/reverse', options);
            });
            return typeof address === 'string' ? address : '';
        } catch {
            return '';
        }
    }

    function searchControl(input, submit, results, select, {root, autocomplete = false} = {}) {
        let generation = 0;
        let timer;
        const close = () => { clearTimeout(timer); generation++; results.hidden = true; };
        input.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
        root ||= input.closest('.geo-search') || input.closest('form');
        document.addEventListener('click', event => {
            if (!root?.contains(event.target) && !results.contains(event.target)) close();
        });
        const search = async () => {
            close();
            const query = input.value.trim();
            if (!query || !window.fetch) return;
            const version = ++generation;
            results.hidden = false;
            results.textContent = t('Searching addresses…');
            try {
                const {places} = await ApiClient.towSearch(query);
                if (version !== generation) return;
                results.replaceChildren();
                for (const place of places) {
                    const option = document.createElement('button');
                    option.type = 'button';
                    option.className = 'quiet';
                    option.textContent = place.label;
                    option.onclick = () => {
                        close();
                        input.value = place.label;
                        select(place);
                    };
                    results.append(option);
                }
                if (!places.length) results.textContent = t('No matching addresses. Select a point on the map.');
            } catch (error) {
                if (version === generation) results.textContent = t(error.message);
            }
        };
        input.addEventListener('input', () => {
            close();
            if (autocomplete && input.value.trim().length >= 3) timer = setTimeout(search, 850);
        });
        if (submit) {
            submit.onclick = search;
            input.addEventListener('keydown', event => {
                if (event.key === 'Enter') { event.preventDefault(); search(); }
            });
        }
        return Object.assign(search, {close});
    }
    function addressControl(select) {
        const root = document.createElement('div');
        root.className = 'geo-search';
        const input = document.createElement('input');
        input.type = 'search';
        const submit = document.createElement('button');
        submit.type = 'button';
        submit.className = 'quiet';
        const results = document.createElement('div');
        results.className = 'geo-search-results';
        results.setAttribute('aria-live', 'polite');
        results.hidden = true;
        const translate = () => {
            input.placeholder = t('Search an address');
            input.setAttribute('aria-label', input.placeholder);
            submit.textContent = t('Search');
        };
        root.append(input, submit, results);
        translate();
        document.addEventListener('ballagh-language', translate);
        searchControl(input, submit, results, select);
        return root;
    }

    window.BallaghGeo = {find, cancel, loading, center, motion, zoom, icon, outline, deviceMarker, controls, button, address, addressControl, searchControl};
})();
