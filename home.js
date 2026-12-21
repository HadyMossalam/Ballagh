(() => {
    const t = key => BallaghPreferences.t(key);
    const $ = id => document.getElementById(id);
    const node = (tag, text, cls) => {
        const element = document.createElement(tag);
        if (text) element.textContent = text;
        if (cls) element.className = cls;
        return element;
    };
    const action = (text, href, cls = 'quiet') => {
        const a = node('a', t(text), cls);
        a.href = href;
        return a;
    };
    const track = (kind, id) => 'track.html?' + new URLSearchParams({view: kind, ...(id && {id})});
    const state = $('home-session-status');
    const guest = $('guest-home');
    const member = $('member-home');
    let user, overview, map, accuracy, marker, incidentPins;
    let locationStatus = '';
    let locating = false, lookup, selection = 0, area, count, overviewLoading = true;
    let nearbyAddress = '', addressVersion = 0;
    let renderedLanguage;
    const nearby = $('home-nearby-title');
    const locate = node('button', '', 'quiet geo-locate');
    locate.type = 'button';
    const mapStatus = $('home-location-status');

    const category = node('select');
    const categories = ['Road Issues', 'Garbage', 'Lighting', 'Traffic Signals', 'Flooding', 'Public Safety',
        'Damaged sidewalks', 'Drainage problems', 'Damaged public infrastructure', 'Other street issues'];
    category.onchange = () => showNearby(area || map.getCenter());
    const icons = ['M4 4h16v16H4Zm8 4v5m0 3h.01', 'M3 16V6h11v10m0-7h4l3 4v3M7 17a2 2 0 1 0 0 .01m10-.01a2 2 0 1 0 0 .01',
        'M12 21s7-5 7-11a7 7 0 0 0-14 0c0 6 7 11 7 11Zm0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', 'M5 4h14v16H5Zm3 5h8m-8 4h8m-8 4h5'];
    const svg = path => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';

    function render() {
        if (!user) return;
        if (renderedLanguage !== document.documentElement.lang) renderWelcome();
        const impact = $('home-stats');
        impact.replaceChildren(node('h2', t('Your impact')));
        impact.classList.toggle('home-loading', overviewLoading);
        if (overviewLoading && window.BallaghLoading) impact.append(window.BallaghLoading.skeleton('Loading your activity…'));
        renderImpact(impact);
        renderActivity();
        renderNearby();
    }
    function renderWelcome() {
        renderedLanguage = document.documentElement.lang;
        const first = user.name.trim().split(/\s+/)[0];
        const hour = new Date().getHours();
        const greeting = hour < 12 ? 'Good morning, {name}.' : hour < 18 ? 'Good afternoon, {name}.' : 'Good evening, {name}.';
        const welcome = $('home-welcome');
        welcome.dataset.daypart = hour < 6 || hour >= 18 ? 'night' : hour < 10 ? 'morning' : 'day';
        const copy = node('div', '', 'home-hero-copy');
        const buttons = node('div', '', 'home-hero-actions');
        buttons.append(action('Report an issue', 'report.html', 'button'), action('Roadside assistance', 'help.html'));
        const heading = node('h1');
        const [before, after] = t(greeting).split('{name}');
        heading.append(before, node('bdi', first), after || '');
        copy.append(heading, node('p', t('A better city starts with you.')), buttons);
        const art = node('img', '', 'home-city');
        art.src = 'images/member-city.svg?v=3';
        art.alt = '';
        welcome.replaceChildren(copy, art);
        const services = $('home-quick-section');
        const quick = node('div', '', 'home-quick');
        const actions = [
            ['Report an issue', 'report.html', 'Add a photo and mark the location.'],
            ['Roadside assistance', 'help.html', 'Get help when your vehicle stops.'],
            ['Explore your city', 'explore.html', 'See public incidents near you.'],
            ['Track requests', 'track.html', 'Follow a report or assistance request.']
        ];
        actions.forEach(([label, href, description], index) => {
            const anchor = action(label, href, 'home-quick-action');
            anchor.replaceChildren(node('strong', t(label)), node('small', t(description)));
            anchor.insertAdjacentHTML('afterbegin', svg(icons[index]));
            anchor.insertAdjacentHTML('beforeend', '<span class="home-arrow" aria-hidden="true">→</span>');
            quick.append(anchor);
        });
        services.replaceChildren(node('h2', t('How can we help you today?')), quick);
    }
    function renderImpact(impact) {
        const values = overview && [
            ['Total submitted reports', overview.stats.total], ['Active reports', overview.stats.active],
            ['Resolved reports', overview.stats.resolved], ['Assistance requests', overview.stats.assistanceTotal]
        ];
        if (values?.every(([,value]) => value === 0)) impact.append(node('p', t('Your impact starts with your first report.')));
        else if (values) {
            const list = node('dl');
            for (const [label,value] of values) {
                const cell = node('div');
                cell.append(node('dt', t(label)), node('dd', Number.isFinite(value) ? value.toLocaleString(document.documentElement.lang) : '—'));
                list.append(cell);
            }
            impact.append(list);
        } else impact.append(node('p', t(overviewLoading ? 'Loading your activity…' : 'Activity unavailable')));
    }
    function renderActivity() {
        const activeReports = $('home-active-reports');
        activeReports.hidden = !overview?.activeReports?.length;
        if (!activeReports.hidden) {
            const reports = node('ul', '', 'home-active-report-list');
            for (const item of overview.activeReports) {
                const row = node('li');
                row.append(action(item.issue, track('reports',item.id)), node('small', t(item.status)));
                reports.append(row);
            }
            activeReports.replaceChildren(node('h2',t('Active reports')),reports);
        }
        const active = $('home-active');
        active.hidden = !overview?.active;
        if (overview?.active) {
            const request = overview.active;
            active.replaceChildren(node('h2', t('Active assistance request')),
                node('p', t(request.service) + ' · ' + t(request.status) + ' · ' + request.id),
                ...(request.provider ? [node('p', t('Provider') + ': ' + request.provider)] : []),
                action('Track request', track('requests', request.id)));
        }
        const activity = $('home-activity');
        activity.replaceChildren(node('h2', t('Recent activity')));
        if (overview && !overview.recent.length) {
            const empty = node('div', '', 'home-empty');
            empty.insertAdjacentHTML('afterbegin', svg('M5 3h14v18H5Zm3 5h8m-8 4h6m-6 4h3m2 2 2 2 5-6'));
            const copy = node('div');
            copy.append(node('h3', t('Your journey starts here.')), node('p', t('Submit your first report and follow its progress.')),
                action('Create your first report', 'report.html'));
            empty.append(copy);
            activity.append(empty);
        } else if (!overview) activity.append(node('p', t(overviewLoading ? 'Loading your activity…' : 'Activity unavailable')));
        for (const item of overview?.recent || []) {
            const row = node('div', '', 'home-activity-row');
            const title = node('div');
            title.append(node('strong', t(item.label)), node('small', [item.id, item.date].filter(Boolean).join(' · ')));
            const status = node('span', t(item.status), 'home-status');
            status.dataset.status = item.status.toLowerCase();
            const phase = /^(finished|resolved|completed)$/i.test(item.status) ? 3 : /^(assigned|in progress|accepted)$/i.test(item.status) ? 2 : 1;
            const progress = node('span', '', 'home-progress');
            progress.setAttribute('aria-hidden', 'true');
            for (let i=0;i<3;i++) progress.append(node('i', '', i < phase ? 'filled' : ''));
            title.append(progress);
            row.append(title, status, action('View details', track(item.kind, item.id)));
            activity.append(row);
        }
    }
    function renderNearby() {
        locate.innerHTML = BallaghGeo.icon;
        locate.append(node('span', t(locating ? BallaghGeo.loading : 'Locate me')));
        locate.setAttribute('aria-busy', String(locating));
        locate.disabled = locating || !map;
        const filter = category.value;
        category.replaceChildren(new Option(t('All categories'), ''), ...categories.map(key => new Option(t(key), key)));
        category.value = filter;
        category.disabled = !map;
        category.setAttribute('aria-label', t('Category'));
        nearby.replaceChildren(node('h2', t('Around you.')), category, locate, action('Explore full map', 'explore.html'));
        mapStatus.textContent = [nearbyAddress, t(locationStatus) || (count ? count + ' ' + t('public incidents') : '')].filter(Boolean).join(' · ');
    }
    async function showNearby(point) {
        if (!map) return;
        area = point;
        count = undefined;
        const request = ++selection;
        lookup?.abort();
        const signal = (lookup = new AbortController()).signal;
        incidentPins.clearLayers();
        const lat = Math.round(point.lat * 100) / 100;
        const lng = Math.round(point.lng * 100) / 100;
        const query = new URLSearchParams({south: Math.max(-90, lat - .02), north: Math.min(90, lat + .02),
            west: Math.max(-180, lng - .025), east: Math.min(180, lng + .025), status: 'active'});
        if (category.value) query.set('category', category.value);
        locationStatus = 'Loading nearby incidents...';
        renderNearby();
        try {
            const {incidents, truncated} = await ApiClient.request('/api/incidents?' + query, {signal, cache: 'no-store'});
            if (request !== selection) return;
            for (const row of incidents) {
                const option = node('div');
                option.append(node('strong', t(row.category)), node('p', row.description?.slice(0, 180)),
                    action('View details', 'incident.html?id=' + encodeURIComponent(row.id)));
                L.circleMarker([row.lat, row.lng], {radius: 6, color: '#b51d35', fillOpacity: .8}).addTo(incidentPins).bindPopup(option);
            }
            count = truncated ? incidents.length + '+' : incidents.length;
            locationStatus = incidents.length ? '' : 'No reported issues in this area.';
        } catch {
            if (signal.aborted) return;
            locationStatus = 'Unable to load incidents. Please try again.';
        }
        renderNearby();
    }
    locate.onclick = async () => {
        if (locating || !map) return;
        const version = ++addressVersion;
        locating = true;
        lookup?.abort();
        selection++;
        nearbyAddress = '';
        locationStatus = BallaghGeo.loading;
        renderNearby();
        try {
            const fix = await BallaghGeo.find();
            const point = L.latLng(fix.latitude, fix.longitude);
            accuracy?.remove();
            marker?.remove();
            accuracy = BallaghGeo.outline(map, point, fix.accuracy);
            marker = BallaghGeo.deviceMarker(map, point);
            map.flyTo(point, BallaghGeo.zoom(fix.accuracy), {animate: BallaghGeo.motion()});
            showNearby(point);
            BallaghGeo.address(point).then(address => {
                if (!address || area !== point || version !== addressVersion) return;
                nearbyAddress = address;
                renderNearby();
            }).catch(() => {});
        } catch (failure) {
            if (failure?.name !== 'AbortError') locationStatus = typeof failure === 'string' ? failure : 'Could not load the map.';
        } finally {
            locating = false;
            renderNearby();
        }
    };
    BallaghSession.ready.then(async result => {
        user = result.user;
        if (result.unavailable) {
            const retry = node('button', t('Retry'), 'quiet');
            retry.type = 'button';
            retry.onclick = () => location.reload();
            state.replaceChildren(node('p', t('Could not verify your session. Refresh to try again.')), retry);
            guest.hidden = false;
            return;
        }
        state.hidden = true;
        if (!user) { guest.hidden = false; return; }
        document.body.classList.add('member-home-active');
        member.hidden = false;
        if (window.L) {
            map = L.map('home-map', {scrollWheelZoom: false}).setView(BallaghGeo.center, 12);
            map.attributionControl.setPrefix(false);
            L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            }).addTo(map);
            incidentPins = L.layerGroup().addTo(map);
            $('home-map').before(BallaghGeo.addressControl(place => {
                BallaghGeo.cancel();
                nearbyAddress = place.label;
                const point = L.latLng(place.lat, place.lng);
                map.flyTo(point, 14, {animate: BallaghGeo.motion()});
                showNearby(point);
            }));
            map.on('click', event => {
                BallaghGeo.cancel();
                nearbyAddress = '';
                const point = event.latlng.wrap();
                map.panTo(point, {animate: BallaghGeo.motion()});
                showNearby(point);
            });
            new ResizeObserver(() => map.invalidateSize({pan: false})).observe($('home-map'));
        } else locationStatus = 'Could not load the map.';
        render();
        try { overview = await ApiClient.home(); } catch { /* Keep unavailable state. */ }
        overviewLoading = false;
        render();
        window.addEventListener('ballagh-report-synced', async () => {
            try { overview = await ApiClient.home(); render(); } catch { /* Keep the latest view. */ }
        });
    });
    document.addEventListener('ballagh-language', render);
})();
