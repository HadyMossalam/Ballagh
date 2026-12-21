(() => {
    const $ = id => document.getElementById(id);
    const t = key => window.BallaghPreferences?.t(key) || key;
    const geo = window.BallaghGeo;
    const form = $('service-form');
    const alert = $('service-alert');
    const receipt = $('service-receipt');
    const submit = form.querySelector('[type="submit"]');
    const governorates = 'Cairo|Giza|Alexandria|Qalyubia|Sharqia|Gharbia|Monufia|Beheira|Kafr El Sheikh|Damietta|Port Said|Ismailia|Suez|Fayoum|Beni Suef|Minya|Assiut|Sohag|Qena|Luxor|Aswan|Red Sea|New Valley|Matrouh|North Sinai|South Sinai'.split('|');
    let current;
    let selectionZoom = 16;
    let locationLabel = '';
    let locationStatus = '';
    let autofilledAddress;
    let map, marker, accuracy, addressRequest;
    let selectionVersion = 0;
    let locating = false;
    let busy = false;
    let complete = false;

    const svg = path => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
    const coordinates = () => current ? current.lat.toFixed(5) + ', ' + current.lng.toFixed(5) : '';
    const reduced = () => !geo.motion();
    function putLocation() {
        const status = current ? t('Selected location') + ': ' + (locationLabel || '\u2066' + coordinates() + '\u2069')
            : t('No location selected. Click the map or use Locate me.');
        $('locationText').textContent = locationStatus ? t(locationStatus) + ' · ' + status : status;
    }

    function changeLocation(point, meters, move = false) {
        const next = L.latLng(point).wrap();
        if (Math.abs(next.lat) > 90 || Math.abs(next.lng) > 180) return;
        selectionVersion++;
        addressRequest?.abort();
        if (!move) geo.cancel();
        current = next;
        selectionZoom = Number.isFinite(meters) ? geo.zoom(meters) : 16;
        locationLabel = locationStatus = '';
        $('lat').value = next.lat.toFixed(6);
        $('lng').value = next.lng.toFixed(6);
        if (!marker) {
            marker = L.marker(next, {draggable: true, title: t('Selected location'), icon: L.divIcon({
                className: 'geo-pin', html: '<span></span>', iconSize: [28, 34], iconAnchor: [14, 30]
            })}).addTo(map);
            marker.on('dragstart', geo.cancel);
            marker.on('dragend', () => changeLocation(marker.getLatLng()));
        } else marker.setLatLng(next);
        if (accuracy) map.removeLayer(accuracy);
        accuracy = geo.outline(map, next, meters);
        marker.getElement()?.classList.toggle('geo-device-fix', Number.isFinite(meters));
        if (move) map.flyTo(next, selectionZoom, {animate: geo.motion(), duration: .65});
        putLocation();
        form.dispatchEvent(new Event('service-location'));
    }

    const inlineLocate = $('locateBtn');
    inlineLocate.insertAdjacentHTML('afterbegin', geo.icon);
    const locateButtons = [inlineLocate];
    function syncLocate() {
        for (const node of locateButtons) {
            node.setAttribute('aria-busy', String(locating));
            node.setAttribute('aria-disabled', String(locating));
            node.title = t('Find my location');
            node.setAttribute('aria-label', t(locating ? geo.loading : 'Find my location'));
        }
        inlineLocate.querySelector('span').textContent = t(locating ? geo.loading : 'Locate me');
        for (const node of locateButtons.slice(1)) {
            const label = node.querySelector('span');
            if (label) label.textContent = t(locating ? geo.loading : 'Locate me');
        }
    }

    async function locate() {
        if (locating || !map) return;
        addressRequest?.abort();
        const version = selectionVersion;
        locating = true;
        locationStatus = geo.loading;
        syncLocate();
        putLocation();
        try {
            const result = await geo.find();
            if (version === selectionVersion) {
                changeLocation([result.latitude, result.longitude], result.accuracy, true);
                lookupAddress();
            }
        } catch (message) {
            if (version === selectionVersion) locationStatus = message?.name === 'AbortError' ? ''
                : typeof message === 'string' ? message : 'Location unavailable. Try again or select a point on the map.';
        } finally {
            locating = false;
            syncLocate();
            putLocation();
        }
    }

    if (window.L) {
        map = L.map($('map'), {minZoom: 4, maxZoom: 19}).setView(geo.center, 12);
        map.attributionControl.setPrefix(false);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        }).addTo(map);
        const floating = geo.button(geo.icon, 'Find my location', locate);
        floating.classList.add('geo-locate');
        locateButtons.push(floating);
        inlineLocate.addEventListener('click', locate);
        geo.controls(map, document.querySelector('.geo-shell'), [floating, geo.button(svg('m3 11 18-8-8 18-2-8-8-2Z'),
            'Recenter map', () => map.flyTo(current || geo.center, current ? selectionZoom : 12, {animate: geo.motion()}))]);
        map.on('click', event => changeLocation(event.latlng));
        const search = geo.addressControl(place => {
            geo.cancel();
            changeLocation([place.lat, place.lng], undefined, true);
            locationLabel = place.label;
            if ($('address')) $('address').value = Array.from(place.label).slice(0, 160).join('');
            putLocation();
            form.dispatchEvent(new Event('service-location'));
        });
        search.id = 'service-address-search';
        document.querySelector('.geo-shell').append(search);
        $('choose-center').onclick = () => changeLocation(map.getCenter());
        const query = new URLSearchParams(location.search);
        if (document.body.dataset.service === 'report' && query.get('from') === 'explore' && query.get('lat') && query.get('lng')) {
            const lat = Number(query.get('lat')), lng = Number(query.get('lng'));
            if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                changeLocation([lat, lng], undefined, true);
            }
        }
    } else {
        locationStatus = 'Could not load the map.';
        inlineLocate.disabled = $('choose-center').disabled = true;
    }
    const lookup = $('lookup-address');
    lookup.hidden = false;
    lookup.onclick = lookupAddress;
    async function lookupAddress() {
        if (!current) return;
        addressRequest?.abort();
        const request = addressRequest = new AbortController();
        const deadline = setTimeout(() => request.abort('timeout'), 8500);
        lookup.disabled = true;
        const version = selectionVersion;
        const originalAddress = $('address')?.value;
        try {
            const result = await geo.address(current, request.signal);
            if (version !== selectionVersion || (request.signal.aborted && request.signal.reason !== 'timeout')) return;
            locationLabel = result;
            locationStatus = result ? '' : 'Address lookup unavailable. You can keep this map selection.';
            if (result && $('address') && $('address').value === originalAddress &&
                (!originalAddress?.trim() || originalAddress === autofilledAddress)) {
                autofilledAddress = Array.from(result).slice(0, 160).join('');
                $('address').value = autofilledAddress;
                $('address').dispatchEvent(new Event('input', {bubbles: true}));
            }
        } catch {
            if (!request.signal.aborted && version === selectionVersion) locationStatus = 'Address lookup unavailable. You can keep this map selection.';
        } finally {
            clearTimeout(deadline);
            if (addressRequest === request) lookup.disabled = false;
            putLocation();
            form.dispatchEvent(new Event('service-location'));
        }
    }

    function fillSelect(select, values, placeholder) {
        const saved = select.value;
        select.replaceChildren(new Option(t(placeholder), ''), ...values.map(key => new Option(t(key), key)));
        select.value = saved;
    }
    function error(message, field) {
        alert.hidden = false;
        alert.dataset.message = message;
        alert.textContent = t(message);
        if (field) field.focus();
        else alert.scrollIntoView({block: 'nearest', behavior: reduced() ? 'instant' : 'smooth'});
    }
    function clearError() {
        alert.hidden = true;
        alert.dataset.message = '';
    }
    function summarize(entries) {
        const summary = $('service-summary');
        summary.replaceChildren();
        for (const [label, value] of entries) {
            const key = document.createElement('dt');
            const text = document.createElement('dd');
            key.textContent = t(label);
            text.textContent = value || '—';
            summary.append(key, text);
        }
    }
    function choices(items, onSelect) {
        let selected;
        const buttons = items.map(item => {
            const btn = document.createElement('button');
            btn.className = 'service-choice';
            btn.type = 'button';
            btn.setAttribute('aria-pressed', 'false');
            btn.innerHTML = '<span class="service-choice-icon">' + svg(item.icon) + '</span><span><strong></strong><small></small><b></b></span><span class="choice-check">' +
                svg('m5 12 4 4L19 6') + '</span>';
            btn.addEventListener('click', () => {
                selected?.setAttribute('aria-pressed', 'false');
                selected = btn;
                btn.setAttribute('aria-pressed', 'true');
                onSelect(item);
            });
            return btn;
        });
        const translate = () => items.forEach((item, i) => {
            const btn = buttons[i];
            btn.querySelector('strong').textContent = t(item.label || item.key);
            btn.querySelector('small').textContent = t(item.description);
            const price = btn.querySelector('b');
            if (item.priceDisplay) {
                const amount = document.createElement('span');
                amount.textContent = new Intl.NumberFormat(document.documentElement.lang).format(item.priceDisplay);
                const currency = document.createElement('small');
                currency.textContent = 'EGP';
                const terms = document.createElement('small');
                terms.textContent = t(item.terms);
                price.className = 'booking-price';
                price.replaceChildren(amount, currency, terms);
            } else price.textContent = item.rate ? t(item.rate) : '';
        });
        translate();
        $('service-options').replaceChildren(...buttons);
        document.addEventListener('ballagh-language', translate);
    }
    function sessionRedirect() {
        const fromExplore = document.body.dataset.service === 'report' && new URLSearchParams(location.search).get('from') === 'explore';
        location.href = fromExplore ? 'auth.html?' + new URLSearchParams({report: location.search}) : 'auth.html';
    }
    async function loadProfile() {
        const {user, unavailable} = await BallaghSession.ready;
        if (unavailable) return error('Could not verify your session. Refresh to try again.');
        if (!user) return sessionRedirect();
        if (user) {
            if (!$('full-name').value) $('full-name').value = user.name || '';
            if (!$('phone').value) $('phone').value = user.phone || '';
        }
    }
    function submitWith(handler, label, track) {
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (busy || complete) return;
            if (!ApiClient.token()) return sessionRedirect();
            clearError();
            busy = true;
            submit.disabled = true;
            submit.setAttribute('aria-busy', 'true');
            try {
                const result = await handler();
                if (!result?.id) return;
                complete = true;
                receipt.dataset.id = result.id;
                receipt.dataset.label = label;
                receipt.dataset.track = track;
                renderReceipt();
                receipt.hidden = false;
                submit.hidden = true;
                receipt.focus();
            } catch (failure) {
                error(failure.message);
            } finally {
                busy = false;
                submit.disabled = complete;
                submit.removeAttribute('aria-busy');
            }
        });
    }
    function renderReceipt() {
        if (!receipt.dataset.id) return;
        const title = document.createElement('strong');
        title.textContent = t(receipt.dataset.label);
        const reference = document.createElement('p');
        reference.textContent = t('Reference') + ': ' + receipt.dataset.id;
        const link = document.createElement('a');
        link.className = 'quiet';
        link.href = 'track.html';
        link.textContent = t(receipt.dataset.track);
        receipt.replaceChildren(title, reference, link);
    }
    function payload() {
        return {
            name: $('full-name').value.trim(), phone: $('phone').value.trim(), governorate: $('governorate').value,
            lat: $('lat').value, lng: $('lng').value,
            mapLink: current ? 'https://www.google.com/maps?q=' + $('lat').value + ',' + $('lng').value : ''
        };
    }
    for (const step of document.querySelectorAll('.service-steps a')) {
        step.addEventListener('click', event => {
            event.preventDefault();
            document.querySelector('.service-steps [aria-current]')?.removeAttribute('aria-current');
            step.setAttribute('aria-current', 'step');
            const section = document.querySelector(step.hash);
            section.focus({preventScroll: true});
            section.scrollIntoView({block: 'start', behavior: reduced() ? 'instant' : 'smooth'});
        });
    }
    function translate() {
        fillSelect($('governorate'), governorates, 'Select Governorate');
        syncLocate();
        putLocation();
        renderReceipt();
        for (const node of document.querySelectorAll('[data-service-label]')) {
            node.setAttribute('aria-label', t(node.dataset.serviceLabel));
        }
        if (alert.dataset.message) alert.textContent = t(alert.dataset.message);
    }
    document.addEventListener('ballagh-language', translate);
    translate();
    if (document.body.dataset.service === 'roadside') {
        const compact = matchMedia('(max-width: 870px)');
        const placeMap = () => {
            if (compact.matches) $('choose').after($('location'));
            else $('review').before($('location'));
        };
        compact.addEventListener('change', placeMap);
        placeMap();
    }
    loadProfile();
    window.BallaghService = {$, form, t, error, clearError, summarize, choices, submitWith, fillSelect, payload,
        map,
        registerLocate(button) {
            button.insertAdjacentHTML('afterbegin', geo.icon);
            locateButtons.push(button);
            button.addEventListener('click', locate);
            if (!map) button.disabled = true;
            syncLocate();
        },
        clearLocation() {
            selectionVersion++;
            addressRequest?.abort();
            geo.cancel();
            marker?.remove();
            accuracy?.remove();
            marker = accuracy = current = undefined;
            locationLabel = locationStatus = $('lat').value = $('lng').value = '';
            putLocation();
            form.dispatchEvent(new Event('service-location'));
        },
        selectLocation(point, move = false) {
            geo.cancel();
            changeLocation(point, undefined, move);
        },
        setMapClick(handler) {
            if (!map) return;
            map.off('click');
            map.on('click', handler || (event => changeLocation(event.latlng)));
        },
        locationSummary: () => locationLabel || coordinates() || t('No location selected')};
})();
