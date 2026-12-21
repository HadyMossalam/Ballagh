(() => {
    const prefs = window.BallaghPreferences;
    const geo = window.BallaghGeo;
    const t = key => prefs.t(key);
    const detail = document.getElementById('incident-detail');
    const state = document.getElementById('explore-state');
    const mapNode = document.getElementById('incident-map');
    const detailId = new URLSearchParams(location.search).get('id');
    const statuses = {
        reported: {label: 'Reported', color: '#b61e32'},
        'in-progress': {label: 'In progress', color: '#9a580e'},
        resolved: {label: 'Resolved', color: '#26735b'}
    };
    const statusFor = row => statuses[row.status] || statuses.reported;
    const categories = ['Road Issues','Garbage','Lighting','Flooding','Damaged sidewalks','Traffic Signals','Drainage problems','Damaged public infrastructure','Public Safety','Other street issues'];
    const paths = ['M7 17l2-10m8 10L15 7m-3 2v2m0 3v2','M8 8h8m-7 2 1 7h4l1-7','M10 14a4 4 0 1 1 4 0v2h-4Zm1 4h2','M12 7q-6 7-3 9t6 0q3-2-3-9','M8 9h4v4h4v4','M10 7h4v10h-4Zm2 2h.01m0 3h.01m0 3h.01','M8 10h8m-8 3h8m-8 3h8','M8 17V9l4-3 4 3v8M7 17h10','M12 7 7 9v3c0 3 2 5 5 6 3-1 5-3 5-6V9l-5-2Z','M9 10h.01m3 0h.01m3 0h.01M9 15h6'];
    let map, cluster, current, currentMarker, accuracy, selected, controller, timer, rows = [];
    let isPicking = false, locating = false;
    let locationZoom = 16;
    const toggleMap = document.getElementById('toggle-map');
    const locateButtons = [];
    const severityColors = {Low:'#257469', Medium:'#99570f', High:'#bb353f', Emergency:'#831a36'};
    const demoToggle = document.getElementById('demo-map');
    const heatToggle = document.getElementById('heatmap');
    const searchList = document.getElementById('incident-query');
    let heat, truncated = false, searchAnchor, addressVersion = 0;
    const retry = document.getElementById('incident-retry');
    const locationState = document.getElementById('location-state');
    const messages = {
        loading: 'Loading nearby incidents...',
        empty: 'No reported issues in this area.',
        failed: 'Unable to load incidents. Please try again.'
    };
    const setMessage = (node, key) => {
        node.dataset.message = key;
        node.textContent = key ? t(key) : '';
    };
    const setState = key => {
        setMessage(state, key);
        if (retry) retry.hidden = key !== messages.failed;
        state.classList.toggle('is-loading', key === messages.loading);
    };
    const setLocation = key => setMessage(locationState, key);
    const create = (tag, text) => {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        return node;
    };
    async function api(route, options = {}) {
        return ApiClient.request('/api/incidents' + route, {...options, cache: 'no-store'});
    }
    function distance(row) {
        const origin = searchAnchor || current;
        const rad = value => value * Math.PI / 180;
        const a = Math.sin(rad(row.lat - origin.lat) / 2) ** 2
            + Math.cos(rad(row.lat)) * Math.cos(rad(origin.lat)) * Math.sin(rad(row.lng - origin.lng) / 2) ** 2;
        return 12742 * Math.asin(Math.sqrt(Math.min(1, a)));
    }
    function show(row) {
        selected = row;
        detail.replaceChildren();
        detail.hidden = false;
        const title = create('h2', row.title === row.category ? t(row.title) : row.title);
        if (row.demoDataset) detail.append(create('strong', t('Demonstration data')));
        if (map) {
            const close = create('button', t('Close'));
            close.className = 'quiet';
            close.onclick = () => { selected = undefined; detail.hidden = true; map.closePopup(); syncSelection(); };
            const handle = create('button');
            handle.type = 'button';
            handle.className = 'incident-sheet-handle';
            handle.setAttribute('aria-label', t('Close'));
            handle.onclick = close.onclick;
            handle.onpointerdown = event => {
                if (event.pointerType === 'mouse') return;
                const start = event.clientY;
                handle.setPointerCapture(event.pointerId);
                handle.onpointerup = end => { if (end.clientY - start >= 36) close.onclick(); };
            };
            detail.prepend(handle);
            detail.append(close);
        }
        detail.append(title, create('p', row.description));
        if (row.photo?.startsWith('data:image/jpeg;base64,')) {
            const photo = create('img');
            photo.className = 'incident-photo';
            photo.alt = t('Public incident photo');
            photo.src = row.photo;
            detail.append(photo);
        }
        const fields = create('dl');
        const values = [
            ['Incident ID', row.id], ['Category', t(row.category)], ['Location', row.location || `${row.lat}, ${row.lng}`],
            ['Reported', row.reportedAt], ['Status', t(statusFor(row).label)],
            ['Severity', t(row.severity)], ['Confirmations', row.confirmations], ['Last update', row.updatedAt]
        ];
        if (searchAnchor || current) values.push(['Distance (km)', distance(row).toFixed(2)]);
        if (row.demoDataset) values.push(['Department', row.department], ['Verification', t(row.verification)]);
        for (const [label, value] of values) {
            if (value != null && value !== '') fields.append(create('dt', t(label)), create('dd', value));
        }
        detail.append(fields);
        if (map) {
            const link = create('a', t('Full incident details'));
            link.href = 'incident.html?id=' + encodeURIComponent(row.id);
            detail.append(link, create('br'));
        }
        if (row.status === 'resolved' || row.demoDataset) return;
        if (!ApiClient.token()) {
            const login = create('a', t('Log in to confirm'));
            login.href = 'auth.html';
            detail.append(login);
            return;
        }
        const confirm = create('button', t('Confirm still present'));
        confirm.className = 'button';
        const feedback = create('p');
        feedback.setAttribute('role', 'status');
        confirm.onclick = async () => {
            confirm.disabled = true;
            try {
                await api('/' + encodeURIComponent(row.id) + '/confirm', {method: 'POST'});
                const data = await api('/' + encodeURIComponent(row.id));
                if (selected?.id === row.id) {
                    show(data.incident);
                    detail.append(create('p', t('Confirmation saved')));
                }
                if (map) schedule();
            } catch {
                feedback.textContent = t('Could not save confirmation');
            } finally {
                confirm.disabled = false;
            }
        };
        detail.append(confirm, feedback);
    }
    async function select(row) {
        show(row);
        syncSelection();
        try {
            const {incident} = await api('/' + encodeURIComponent(row.id));
            if (selected?.id === row.id) show(incident);
        } catch {
            if (selected?.id === row.id) setState('Could not load incident details.');
        }
    }
    function mapPoint(row) {
        const lng = Number(row.lng);
        return [Number(row.lat), lng + 360 * Math.round((map.getCenter().lng - lng) / 360)];
    }
    function syncSelection() {
        for (const button of document.querySelectorAll('#incident-list button')) {
            if (button.dataset.incident === selected?.id) button.setAttribute('aria-current', 'true');
            else button.removeAttribute('aria-current');
        }
    }
    function reveal(row, label) {
        select(row);
        const content = create('div');
        content.append(create('strong', row.title), create('p', row.location), create('small', label));
        L.popup({autoPan: false, offset: [0, -13]})
            .setLatLng(mapPoint(row)).setContent(content).openOn(map);
    }
    function displayedRows() {
        const query = searchList.value.trim().toLocaleLowerCase();
        return query ? rows.filter(row => [row.id,row.title,row.location,t(row.category)].some(value =>
            String(value || '').toLocaleLowerCase().includes(query))) : rows;
    }
    function renderHeat() {
        heat.hidden = !heatToggle.checked;
        if (heat.hidden) return;
        const size = map.getSize();
        const scale = window.devicePixelRatio || 1;
        heat.width = size.x * scale;
        heat.height = size.y * scale;
        const ctx = heat.getContext('2d');
        ctx.scale(scale, scale);
        for (const row of displayedRows()) {
            const p = map.latLngToContainerPoint(mapPoint(row));
            const falloff = ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,27);
            falloff.addColorStop(0,'rgba(181,29,53,.66)');
            falloff.addColorStop(.6,'rgba(228,106,39,.24)');
            falloff.addColorStop(1,'rgba(231,122,40,0)');
            ctx.fillStyle = falloff;
            ctx.fillRect(p.x-27,p.y-27,54,54);
        }
    }
    function render() {
        const list = document.getElementById('incident-list');
        list.replaceChildren();
        cluster.clearLayers();
        const visible = displayedRows();
        document.getElementById('incident-count').textContent = visible.length + (truncated && !searchList.value ? '+' : '');
        for (const row of visible) {
            const category = categories.indexOf(row.category);
            const index = category === -1 ? categories.length - 1 : category;
            const label = t(row.category) || row.title;
            const status = statusFor(row);
            const accessibleLabel = label + ' · ' + t(status.label) + (row.demoDataset ? ' · ' + t('Demonstration data') : '');
            const marker = L.marker(mapPoint(row), {
                title: accessibleLabel, alt: accessibleLabel,
                icon: L.divIcon({
                    className: 'incident-pin', iconSize: [32, 36], iconAnchor: [16, 18],
                    html: `<svg viewBox="0 0 24 26" aria-hidden="true" style="--pin:${severityColors[row.severity] || status.color}"><circle cx="12" cy="12" r="11"/><path d="${paths[index]}"/></svg>`
                })
            });
            marker.on('click', () => reveal(row, accessibleLabel));
            cluster.addLayer(marker);
            const item = create('li');
            const button = create('button', row.title);
            button.append(create('small', [row.location, accessibleLabel].filter(Boolean).join(' · ')));
            button.className = 'quiet';
            button.dataset.incident = row.id;
            button.onclick = () => {
                if (mapNode.hidden) toggleMap.click();
                map.setView(mapPoint(row), Math.max(16,map.getZoom()));
                reveal(row, accessibleLabel);
            };
            item.append(button);
            list.append(item);
        }
        syncSelection();
        renderHeat();
    }
    async function load() {
        if (document.hidden || isPicking) return;
        controller?.abort();
        const request = new AbortController();
        controller = request;
        const b = map.getBounds();
        const wrap = value => ((value + 180) % 360 + 360) % 360 - 180;
        // Request a rounded box, then filter the exact viewport locally.
        // Location and accuracy never go in an API request.
        const down = value => Math.floor(value * 100) / 100;
        const up = value => Math.ceil(value * 100) / 100;
        const west = down(b.getWest());
        const east = up(b.getEast());
        const worldwide = east - west >= 360;
        const params = new URLSearchParams({
            south: Math.max(-90, down(b.getSouth())), north: Math.min(90, up(b.getNorth())),
            west: worldwide ? -180 : Number(wrap(west).toFixed(2)),
            east: worldwide ? 180 : Number(wrap(east).toFixed(2))
        });
        const filters = new FormData(document.getElementById('filters'));
        if (demoToggle.checked) params.set('demo','1');
        for (const key of ['category', 'severity', 'since']) if (filters.get(key)) params.set(key, filters.get(key));
        if (filters.get('status') || !filters.has('resolved')) params.set('status', filters.get('status') || 'active');
        const radius = Number(filters.get('distance'));
        if (radius && !(searchAnchor || current)) { setState('Locate yourself to use the distance filter.'); return; }
        setState(messages.loading);
        const skeleton = window.BallaghLoading?.skeleton(messages.loading);
        if (skeleton) state.after(skeleton);
        try {
            const data = await api('?' + params, {signal: request.signal});
            if (request.signal.aborted) return;
            if (!Array.isArray(data.incidents)) throw new Error('Invalid incident list');
            window.BallaghReportDrafts?.savePublic(params.toString(), data.incidents).catch(() => {});
            rows = data.incidents.filter(row => b.contains(mapPoint(row)) && (!radius || distance(row) <= radius));
            truncated = data.truncated;
            render();
            if (selected) {
                const fresh = data.incidents.find(row => row.id === selected.id);
                if (fresh && (fresh.updatedAt !== selected.updatedAt || fresh.status !== selected.status ||
                    fresh.confirmations !== selected.confirmations)) {
                    show({...fresh, photo: selected.photo});
                }
            }
            setState(data.truncated ? 'Zoom in to see more incidents.' : rows.length ? '' : messages.empty);
        } catch (error) {
            if (request.signal.aborted) return;
            const cached = await window.BallaghReportDrafts?.loadPublic(params.toString()).catch(() => null);
            if (request.signal.aborted) return;
            rows = cached ? cached.filter(row => b.contains(mapPoint(row)) && (!radius || distance(row) <= radius)) : [];
            truncated = false;
            render();
            setState(cached ? 'Showing saved public incidents. Reconnect for live updates.' : messages.failed);
        } finally {
            skeleton?.remove();
        }
    }
    function schedule() {
        clearTimeout(timer);
        controller?.abort();
        timer = setTimeout(load, 280);
    }
    function updateLocationButtons() {
        for (const button of locateButtons) {
            button.title = t('Find my location');
            button.setAttribute('aria-label', t(locating ? 'Finding your location…' : 'Find my location'));
            button.setAttribute('aria-busy', String(locating));
            button.setAttribute('aria-disabled', String(locating));
        }
    }
    function setLocating(value) {
        locating = value;
        updateLocationButtons();
    }
    async function locate() {
        if (locating) return;
        const version = ++addressVersion;
        setLocating(true);
        setLocation(geo.loading);
        try {
            const coords = await geo.find();
            setLocation('');
            isPicking = false;
            if (mapNode.hidden) toggleMap.click();
            current = L.latLng(coords.latitude, coords.longitude);
            searchAnchor = current;
            locationZoom = geo.zoom(coords.accuracy);
            if (currentMarker) map.removeLayer(currentMarker);
            if (accuracy) map.removeLayer(accuracy);
            const point = mapPoint(current);
            accuracy = geo.outline(map, point, coords.accuracy);
            currentMarker = geo.deviceMarker(map, point);
            map.flyTo(point, locationZoom, {animate: geo.motion()});
            geo.address(current).then(address => {
                if (address && addressVersion === version && !isPicking) locationState.textContent = address;
            }).catch(() => {});
        } catch (message) {
            if (message?.name !== 'AbortError') {
                setLocation(typeof message === 'string' ? message : 'Location unavailable. Try again or select a point on the map.');
            } else if (locationState.dataset.message === geo.loading) setLocation('');
        } finally {
            setLocating(false);
        }
    }
    function addLocateButton(button) {
        button.insertAdjacentHTML('afterbegin', geo.icon);
        button.addEventListener('click', locate);
        locateButtons.push(button);
    }
    function filterOptions() {
        searchList.placeholder = t('Search incidents');
        const sets = {
            category: categories.map(category => [category, category]),
            'status-filter': Object.entries(statuses).map(([key, {label}]) => [key, label]),
            severity: ['Low', 'Medium', 'High', 'Emergency'].map(value => [value, value])
        };
        for (const [id, options] of Object.entries(sets)) {
            const select = document.getElementById(id);
            const saved = select.value;
            select.replaceChildren(new Option(t('All'), ''), ...options.map(([value, label]) => new Option(t(label), value)));
            select.value = saved;
        }
    }
    document.addEventListener('ballagh-language', () => {
        setState(state.dataset.message || '');
        if (selected) show(selected);
        if (map) {
            setLocation(locationState.dataset.message || '');
            updateLocationButtons();
            filterOptions();
            render();
        }
    });
    if (!mapNode) {
        if (!detailId) { setState('Incident not found'); return; }
        setState('Loading incidents…');
        api('/' + encodeURIComponent(detailId)).then(data => { show(data.incident); setState(''); })
            .catch(error => setState(error.status === 404 ? 'Incident not found' : 'Could not load incidents.'));
        return;
    }
    if (!window.L || !geo) { setState('Could not load the map.'); return; }
    map = L.map(mapNode, {minZoom: 3, maxZoom: 19}).setView(geo.center, 12);
    map.attributionControl.setPrefix(false);
    geo.controls(map, mapNode, [geo.button('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 11 18-8-8 18-2-8-8-2Z"/></svg>',
        'Recenter map', () => map.flyTo(current ? mapPoint(current) : geo.center, current ? locationZoom : 12, {animate: geo.motion()}))]);
    map.on('dragstart', geo.cancel);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, keepBuffer: 4, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    cluster = (L.markerClusterGroup ? L.markerClusterGroup() : L.layerGroup()).addTo(map);
    heat = create('canvas');
    heat.className = 'incident-heat';
    heat.setAttribute('aria-hidden', 'true');
    heat.hidden = true;
    mapNode.append(heat);
    map.on('move resize', () => { if (heatToggle.checked) renderHeat(); });
    heatToggle.addEventListener('change', renderHeat);
    searchList.addEventListener('input', render);
    demoToggle.addEventListener('change', () => {
        selected = undefined;
        map.closePopup();
        detail.hidden = true;
        document.getElementById('demo-notice').hidden = !demoToggle.checked;
        rows = [];
        render();
        if (demoToggle.checked) {
            document.querySelector('[name="resolved"]').checked = true;
            map.fitBounds([[29.94,30.91],[30.23,31.51]], {animate: geo.motion()});
        }
        schedule();
    });
    const mapLocate = L.control({position: 'bottomright'});
    mapLocate.onAdd = () => {
        const root = L.DomUtil.create('div', 'map-locate-control');
        const button = create('button');
        button.className = 'locate-button';
        button.type = 'button';
        button.setAttribute('aria-describedby', 'location-state');
        root.append(button);
        L.DomEvent.disableClickPropagation(root);
        L.DomEvent.disableScrollPropagation(root);
        addLocateButton(button);
        return root;
    };
    mapLocate.addTo(map);
    addLocateButton(document.getElementById('locate'));
    updateLocationButtons();
    retry.addEventListener('click', load);
    window.addEventListener('ballagh-report-synced', schedule);
    filterOptions();
    map.on('moveend', schedule);
    map.on('click', event => {
        if (!isPicking) return;
        const coords = event.latlng.wrap();
        location.href = 'report.html?' + new URLSearchParams({lat: coords.lat.toFixed(6), lng: coords.lng.toFixed(6), from: 'explore'});
    });
    document.getElementById('pick-report').onclick = () => {
        addressVersion++;
        geo.cancel();
        isPicking = !isPicking;
        if (isPicking) {
            controller?.abort();
            mapNode.hidden = false;
            map.invalidateSize();
            mapNode.scrollIntoView({block: 'nearest'});
            setState('');
            setLocation('Select the incident location on the map.');
            if (current) {
                const use = create('a', t('Use my location for report'));
                use.href = 'report.html?' + new URLSearchParams({lat: current.lat, lng: current.lng, from: 'explore'});
                locationState.append(' ', use);
            }
        } else {
            setLocation('');
            schedule();
        }
    };
    toggleMap.onclick = event => {
        mapNode.hidden = !mapNode.hidden;
        event.currentTarget.setAttribute('aria-expanded', String(!mapNode.hidden));
        event.currentTarget.textContent = t(mapNode.hidden ? 'Show map' : 'Hide map');
        if (!mapNode.hidden) map.invalidateSize();
    };
    const placeForm = document.getElementById('place-search');
    const placeResults = create('div');
    placeResults.className = 'geo-search-results explore-address-results';
    placeResults.hidden = true;
    placeResults.setAttribute('aria-live', 'polite');
    placeForm.after(placeResults);
    const searchAddress = geo.searchControl(document.getElementById('place'), null, placeResults, place => {
        addressVersion++;
        geo.cancel();
        searchAnchor = L.latLng(place.lat,place.lng);
        setLocation('');
        map.flyTo([place.lat, place.lng], 15, {animate: geo.motion()});
    });
    placeForm.onsubmit = event => {
        event.preventDefault();
        const query = document.getElementById('place').value.trim().toLowerCase();
        const cities = {cairo:[30.0444,31.2357], giza:[30.0131,31.2089], alexandria:[31.2001,29.9187], mansoura:[31.0409,31.3785], suez:[29.9668,32.5498], luxor:[25.6872,32.6396], aswan:[24.0889,32.8998]};
        const parts = query.split(',').map(part => part.trim());
        const point = Object.hasOwn(cities, query) ? cities[query]
            : parts.length === 2 && parts.every(Boolean) ? parts.map(Number) : [];
        if (point.length !== 2 || !point.every(Number.isFinite) || Math.abs(point[0]) > 90 || Math.abs(point[1]) > 180) {
            if (parts.length === 2 && parts.every(part => part && Number.isFinite(Number(part)))) {
                setLocation('Choose a listed city or enter valid coordinates.');
            } else searchAddress();
            return;
        }
        placeResults.hidden = true;
        addressVersion++;
        geo.cancel();
        searchAnchor = L.latLng(point);
        setLocation('');
        map.setView(point, 13);
    };
    document.getElementById('filters').addEventListener('change', schedule);
    document.getElementById('filters').addEventListener('reset', () => {
        searchList.value = '';
        schedule();
    });
    document.getElementById('filters').addEventListener('submit', event => event.preventDefault());
    setInterval(load, 30000);
    document.addEventListener('visibilitychange', () => document.hidden ? controller?.abort() : schedule());
    window.addEventListener('online', schedule);
    window.addEventListener('offline', () => setState(messages.failed));
    if (detailId) api('/' + encodeURIComponent(detailId)).then(({incident}) => {
        map.setView([incident.lat, incident.lng], 15);
        show(incident);
    }).catch(() => setState('Incident not found'));
    schedule();
})();
