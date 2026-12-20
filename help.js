(() => {
    const {$, form, t, error, clearError, summarize, choices, submitWith, payload, locationSummary, map,
        selectLocation, setMapClick, clearLocation, registerLocate} = BallaghService;
    const items = [
        {key: 'Battery Jump Start', priceDisplay: 200, terms: 'Fixed price', icon: 'M3 7h17v12H3zm17 4h2v4h-2M12 9l-3 5h4l-2 3', description: 'Restart a car with a flat battery'},
        {key: 'Battery Delivery + Installation', priceDisplay: 350, terms: 'Starting price · battery extra', icon: 'M3 7h17v12H3zm17 4h2v4h-2M7 13h4m5-2v4m-2-2h4', description: 'A replacement battery fitted on site'},
        {key: 'Tow Truck Service', tow: true, priceDisplay: 1000, terms: 'Up to 22 km · route estimate', icon: 'M3 17V8h10l4 5h4v4h-2m-4 0H9m-4 0H3m2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0m10 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 8l5-5 5 6', description: 'Move a vehicle that cannot be driven'},
        {key: 'Fuel Delivery Assistance', label: 'Fuel Delivery', priceDisplay: 250, terms: 'Fixed price', icon: 'M4 21V4h10v17M2 21h14M6 7h6v5H6zm8 8h2v3a2 2 0 0 0 4 0v-6l-3-3', description: 'Get help when you run out of fuel'},
        {key: 'Tyre Replacement Service', label: 'Tyre Replacement', priceDisplay: 350, terms: 'Fixed price', icon: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 0v5l4 3m-4-3-4 3', description: 'Help changing a damaged tyre'}
    ];
    let selected, destination, destinationPin, polyline, routeData, routeTimer;
    let routeKey = '', routeMessage = '', picking = 'pickup', routeVersion = 0;
    const money = amount => new Intl.NumberFormat(document.documentElement.lang, {
        style: 'currency', currency: 'EGP', maximumFractionDigits: 2
    }).format(amount);
    const payment = () => new FormData(form).get('payment');
    const readRoute = () => {
        const {lat, lng} = payload();
        return {pickup: lat && lng ? {lat: Number(lat), lng: Number(lng)} : null, destination,
            waitHours: $('tow-wait').valueAsNumber || 0};
    };
    const pointText = point => point ? point.lat.toFixed(5) + ', ' + point.lng.toFixed(5) : '';
    function state(message, retry = false) {
        routeMessage = message;
        $('tow-state').textContent = message ? t(message) : '';
        $('tow-retry').hidden = !retry;
    }
    function update() {
        const entries = [['Selected service', selected ? t(selected.label || selected.key) : '']];
        const isTow = selected?.tow === true;
        $('tow-estimate').hidden = $('tow-locations').hidden = !isTow;
        $('standard-pickup-address').hidden = isTow;
        if ($('service-address-search')) $('service-address-search').hidden = isTow;
        $('address').required = !isTow;
        $('locateBtn').hidden = isTow;
        $('tow-wait').disabled = !isTow;
        $('tow-swap').disabled = !readRoute().pickup || !destination;
        $('tow-pickup-search').required = $('tow-destination').required = isTow;
        if (isTow) {
            const quote = routeData?.quote;
            const summary = $('tow-route-summary');
            summary.hidden = !quote;
            if (quote) {
                const distance = new Intl.NumberFormat(document.documentElement.lang, {
                    style: 'unit', unit: 'kilometer', maximumFractionDigits: 2
                }).format(quote.distanceMeters / 1000);
                const duration = Math.ceil(quote.durationSeconds / 60).toLocaleString(document.documentElement.lang) + ' ' + t('minutes');
                summary.replaceChildren(...[['Road distance', distance], ['Estimated driving time', duration], ['Estimated total', money(quote.total)]].map(([label, value]) => {
                    const cell = document.createElement('div');
                    const key = document.createElement('dt');
                    const amount = document.createElement('dd');
                    key.textContent = t(label);
                    amount.textContent = value;
                    cell.append(key, amount);
                    return cell;
                }));
            }
            entries.push(['Destination address', $('tow-destination').value || pointText(destination)],
                ['Road distance', quote ? (quote.distanceMeters / 1000).toLocaleString(document.documentElement.lang, {maximumFractionDigits: 2}) + ' km' : ''],
                ['Estimated driving time', quote ? Math.ceil(quote.durationSeconds / 60) + ' ' + t('minutes') : ''],
                ['Transportation fee', quote ? money(quote.transport) : t('Up to 22 km: 1000 EGP')],
                ['Additional charges', quote ? money(quote.waiting) : t('Waiting: 150 EGP/hour')],
                ['Estimated total', quote ? money(quote.total) : '']);
        } else if (selected) {
            $('tow-route-summary').hidden = true;
            const battery = selected.key === 'Battery Delivery + Installation';
            entries.push(['Base price', money(selected.priceDisplay)]);
            if (battery) entries.push(['Additional charges', t('Battery price depends on the battery type.')]);
            entries.push(['Estimated total', battery ? t('350 EGP + Battery Price') : money(selected.priceDisplay)]);
        }
        $('payment-demo').hidden = payment() !== 'Card';
        entries.push(['Location', locationSummary()]);
        summarize(entries);
    }
    function route(force = false) {
        if (!selected?.tow) return;
        const points = readRoute();
        const key = JSON.stringify(points);
        if (!force && key === routeKey) return;
        const version = ++routeVersion;
        routeKey = key;
        routeData = undefined;
        if (polyline) { polyline.remove(); polyline = undefined; }
        clearTimeout(routeTimer);
        if (!points.pickup || !points.destination) {
            state('Choose pickup and destination on the map.');
            update();
            return;
        }
        state('Calculating road route…');
        update();
        routeTimer = setTimeout(async () => {
            try {
                const data = await ApiClient.towQuote(points);
                if (!selected?.tow || version !== routeVersion) return;
                routeData = data;
                if (map) {
                    polyline = L.geoJSON(data.geometry, {style: {className: 'tow-route-line', color: '#b51d35', weight: 5}, interactive: false}).addTo(map);
                    map.fitBounds(polyline.getBounds(), {padding: [30, 30], maxZoom: 16, animate: BallaghGeo.motion()});
                    if (BallaghGeo.motion()) polyline.eachLayer(layer => {
                        const path = layer.getElement();
                        const length = path?.getTotalLength();
                        if (length) path.animate({strokeDasharray: [`0 ${length}`, `${length} 0`]}, {duration: 780, easing: 'ease-out'});
                    });
                }
                state('Route ready. Confirm both addresses before booking.');
            } catch (failure) {
                if (selected?.tow && version === routeVersion) state(failure.message, true);
            }
            update();
        }, 750);
    }
    function selectDestination(point) {
        if (!map) return;
        const next = L.latLng(point).wrap();
        destination = {lat: next.lat, lng: next.lng};
        if (!destinationPin) {
            destinationPin = L.marker(next, {draggable: true, title: t('Destination address'), icon: L.divIcon({
                className: 'geo-pin tow-destination-pin', html: '<span></span>', iconSize: [28, 34], iconAnchor: [14, 30]
            })}).addTo(map);
            destinationPin.on('dragend', () => selectDestination(destinationPin.getLatLng()));
        } else {
            destinationPin.setLatLng(next);
            if (!map.hasLayer(destinationPin)) destinationPin.addTo(map);
        }
        route();
    }
    function choosePoint(kind) {
        picking = kind;
        $('pick-pickup').setAttribute('aria-pressed', String(kind === 'pickup'));
        $('pick-destination').setAttribute('aria-pressed', String(kind === 'destination'));
    }
    $('pick-pickup').onclick = () => choosePoint('pickup');
    $('pick-destination').onclick = () => choosePoint('destination');
    $('tow-retry').onclick = () => route(true);
    registerLocate($('tow-locate'));
    $('tow-locate').addEventListener('click', () => choosePoint('pickup'));
    const setPickupAddress = text => { $('address').value = $('tow-pickup-search').value = text; };
    const closeSearch = () => {
        for (const search of towSearchControls) search.close();
    };
    $('clear-pickup').onclick = () => {
        closeSearch();
        setPickupAddress('');
        clearLocation();
        $('tow-pickup-search').focus();
    };
    $('clear-destination').onclick = () => {
        closeSearch();
        $('tow-destination').value = '';
        destination = undefined;
        destinationPin?.remove();
        route();
        $('tow-destination').focus();
    };
    $('tow-swap').onclick = () => {
        const {pickup, destination: dropoff} = readRoute();
        if (!pickup || !dropoff) return;
        closeSearch();
        const previous = $('address').value;
        setPickupAddress($('tow-destination').value);
        $('tow-destination').value = previous;
        selectDestination(pickup);
        selectLocation(dropoff);
    };
    const towSearchControls = ['pickup', 'destination'].map(kind => {
        const input = $(kind === 'pickup' ? 'tow-pickup-search' : 'tow-destination');
        return BallaghGeo.searchControl(input, $('search-' + kind), $('tow-results-' + kind), place => {
            input.value = Array.from(place.label).slice(0, 160).join('');
            if (kind === 'pickup') {
                setPickupAddress(input.value);
                selectLocation([place.lat, place.lng], true);
            } else {
                selectDestination([place.lat, place.lng]);
                if (!payload().lat) map.setView([place.lat, place.lng], 15);
            }
            update();
        }, {root: input.closest('.tow-field'), autocomplete: true});
    });
    $('tow-pickup-search').oninput = () => { $('address').value = $('tow-pickup-search').value; };
    $('address').oninput = () => { $('tow-pickup-search').value = $('address').value; };

    choices(items, item => {
        selected = item;
        closeSearch();
        routeVersion++;
        clearError();
        clearTimeout(routeTimer);
        routeKey = '';
        routeData = undefined;
        if (polyline) { polyline.remove(); polyline = undefined; }
        if (destinationPin) destinationPin.remove();
        if (item.tow) {
            $('tow-pickup-search').value = $('address').value;
            if (destinationPin) destinationPin.addTo(map);
            setMapClick(event => {
                if (picking === 'pickup') selectLocation(event.latlng);
                else selectDestination(event.latlng);
            });
            route();
        } else setMapClick();
        update();
    });
    form.addEventListener('input', event => {
        if (event.target === $('tow-wait')) route();
        update();
    });
    form.addEventListener('change', update);
    form.addEventListener('service-location', () => { route(); update(); });
    document.addEventListener('ballagh-language', () => {
        if (routeMessage) $('tow-state').textContent = t(routeMessage);
        update();
    });
    update();
    const savePreparation = document.createElement('button');
    savePreparation.type = 'button';
    savePreparation.className = 'quiet';
    savePreparation.textContent = t('Save assistance draft');
    const preparationStatus = document.createElement('p');
    preparationStatus.setAttribute('role', 'status');
    const submitButton = form.querySelector('[type="submit"]');
    submitButton.before(savePreparation, preparationStatus);
    let preparationOwner;
    const preparationStore = window.BallaghReportDrafts;
    savePreparation.disabled = true;
    BallaghSession.ready.then(async session => {
        let owner = session.user;
        if (!owner && session.unavailable && ApiClient.token()) {
            try { owner = JSON.parse(localStorage.getItem('currentUser')); } catch { /* No usable local account. */ }
        }
        if (!owner?.id || !preparationStore) return;
        preparationOwner = owner.id;
        savePreparation.disabled = false;
        const draft = await preparationStore.load(preparationOwner, 'assistance-draft');
        if (!draft || selected) return;
        const index = items.findIndex(item => item.key === draft.service);
        if (index < 0) return;
        $('service-options').children[index]?.click();
        if (map && draft.pickup) selectLocation([draft.pickup.lat, draft.pickup.lng], true);
        if (map && draft.destination && selected?.tow) selectDestination(draft.destination);
        $('address').value = $('tow-pickup-search').value = draft.address || '';
        $('tow-destination').value = draft.destinationAddress || '';
        preparationStatus.textContent = t('Saved draft. Review it before sending. No assistance has been dispatched.');
    }).catch(() => {});
    savePreparation.addEventListener('click', async () => {
        if (!selected || !preparationOwner) return;
        try {
            await preparationStore.save(preparationOwner, 'assistance-draft', {
                service: selected.key, ...readRoute(),
                address: selected.tow ? $('tow-pickup-search').value : $('address').value,
                destinationAddress: $('tow-destination').value
            });
            preparationStatus.textContent = t('Saved draft. Review it before sending. No assistance has been dispatched.');
        } catch { preparationStatus.textContent = t('Could not save the draft on this device.'); }
    });
    submitWith(async () => {
        if (!selected) return error('Please select a service', $('service-options').firstElementChild);
        const data = payload();
        if (!data.lat || !data.lng) return error('Select location on map', $('locateBtn'));
        if (selected.tow && (!routeData || routeData.quote.expiresAt <= Date.now() / 1000)) {
            route(true);
            return error('Request a current tow quote first.');
        }
        if (selected.tow && !$('tow-destination').value.trim()) return error('Confirm the destination address.', $('tow-destination'));
        const {request} = await ApiClient.createRequest({
            ...data, service: selected.key, address: $('address').value.trim(), paymentMethod: payment(),
            ...(selected.tow && {towToken: routeData.token, destinationAddress: $('tow-destination').value.trim()})
        });
        if (request?.id && preparationOwner) await preparationStore.remove(preparationOwner, 'assistance-draft').catch(() => {});
        return request;
    }, 'Assistance request submitted', 'Track request');
})();
