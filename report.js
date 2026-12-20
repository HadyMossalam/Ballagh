(() => {
    const {$, form, t, error, clearError, summarize, choices, submitWith, fillSelect, payload, locationSummary, selectLocation, map} = BallaghService;
    const categories = [
        ['Road Issues', 'Potholes, cracks and damaged roads', 'M5 21 8 3m8 0 3 18M12 4v3m0 4v3m0 4v3'],
        ['Garbage', 'Waste buildup and cleaning issues', 'M4 7h16M6 7l1 14h10l1-14M9 7V4h6v3m-5 3v7m4-7v7'],
        ['Lighting', 'Street lighting failures', 'M9 18h6m-5 3h4m-5-5v-2a6 6 0 1 1 6 0v2'],
        ['Traffic Signals', 'Broken or inactive traffic lights', 'M8 3h8v18H8Zm4 4h.01m0 5h.01m0 5h.01'],
        ['Flooding', 'Water leaks and flooded streets', 'M12 2C9 7 6 10 6 14a6 6 0 0 0 12 0c0-4-3-7-6-12Zm-2 14 2 2'],
        ['Public Safety', 'Dangerous public conditions', 'M12 3 2 21h20ZM12 9v5m0 3h.01'],
        ['Damaged sidewalks', 'Cracked or obstructed walkways', 'M3 18h18M5 16h5v-5h5V6h4'],
        ['Drainage problems', 'Blocked drains and pooling water', 'M3 7h18M3 12h18M3 17h18M8 5v14m8-14v14'],
        ['Damaged public infrastructure', 'Damaged public facilities', 'M3 21h18M5 21V9l7-5 7 5v12m-9 0v-7h4v7'],
        ['Other street issues', 'Other problems in public spaces', 'M4 6h16v12H4Zm4 6h.01m4 0h.01m4 0h.01']
    ].map(([key, description, icon]) => ({key, description, icon, label: key === 'Flooding' ? 'Flooding / Water Leakage' : key}));
    const priorities = ['Low', 'Medium', 'High', 'Emergency'];
    const priorityHints = ['Minor inconvenience', 'Needs attention', 'Significant disruption', 'Immediate danger'];
    const limit = 65535; // MySQL TEXT limit in bytes, including multilingual input.
    const progress = $('evidence-progress');
    const suggestion = $('service-suggestion');
    let category, file, previewUrl, checked, account, pickVersion = 0, submission;
    const drafts = window.BallaghReportDrafts;
    const workStatus = $('report-work-status');
    const notes = $('retry-report');
    const text = key => { workStatus.dataset.message = key; workStatus.textContent = t(key); };
    document.addEventListener('ballagh-language', () => text(workStatus.dataset.message || ''));
    const online = () => navigator.onLine && window.BallaghPlatform?.connected !== false;

    function update() {
        const description = $('description').value.trim();
        const bytes = new TextEncoder().encode(description).length;
        $('description-count').textContent = bytes.toLocaleString(document.documentElement.lang) + ' / 65,535 ' + t('bytes');
        $('description').setCustomValidity(bytes > limit ? t('Description is too long.') : '');
        const publish = $('publish-explore').checked;
        const photo = $('publish-explore-photo');
        photo.disabled = !publish || !/^image\/(jpeg|png|webp)$/i.test(file?.type || '');
        if (photo.disabled) photo.checked = false;
        const priorityIndex = priorities.indexOf($('priority').value);
        summarize([
            ['Issue type', category ? t(category.label) : ''],
            ['Priority', priorityIndex >= 0 ? t(priorities[priorityIndex]) + ' · ' + t(priorityHints[priorityIndex]) : ''],
            ['Description', description],
            ['Evidence', file?.name],
            ['Location', locationSummary()],
            ['Public visibility', t(publish ? 'Public on Explore' : 'Private report') + (photo.checked ? ' · ' + t('Photo included') : '')]
        ]);
    }

    choices(categories, item => { category = item; suggestion.hidden = true; clearError(); update(); });
    function renderOptions() {
        fillSelect($('priority'), priorities, 'Select Priority Level');
        [...$('priority').options].slice(1).forEach((option, i) => {
            option.textContent = t(option.value) + ' · ' + t(priorityHints[i]);
        });
        update();
    }
    renderOptions();
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    form.addEventListener('service-location', () => { suggestion.hidden = true; update(); });
    document.addEventListener('ballagh-language', renderOptions);

    async function chooseMedia(next) {
        const version = ++pickVersion;
        if (!next) return selectMedia(null);
        try {
            const attachment = await BallaghMedia.prepare(next);
            if (version === pickVersion) selectMedia(attachment);
        } catch (failure) {
            if (version === pickVersion) error(failure.message);
        }
    }

    function selectMedia(next) {
        clearError();
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        file = next;
        const panel = $('evidence-media');
        $('evidence-preview').hidden = !file;
        panel.replaceChildren();
        if (file) {
            const isVideo = file.type.startsWith('video/');
            const node = document.createElement(isVideo ? 'video' : 'img');
            previewUrl = URL.createObjectURL(file);
            node.src = previewUrl;
            if (isVideo) { node.controls = true; node.preload = 'metadata'; }
            else node.alt = t('Evidence preview');
            panel.append(node);
            $('evidence-name').textContent = file.name;
        }
        update();
    }
    for (const id of ['mediaInput', 'cameraInput', 'videoInput']) {
        $(id).onchange = () => { if ($(id).files[0]) chooseMedia($(id).files[0]); $(id).value = ''; };
    }
    const coarsePointer = matchMedia('(pointer: coarse)').matches;
    const nativeCamera = Boolean(window.BallaghPlatform?.plugins.Camera);
    $('camera-label').hidden = nativeCamera || !coarsePointer;
    $('video-label').hidden = !coarsePointer && !nativeCamera;
    $('native-camera').hidden = !nativeCamera;
    $('native-camera').onclick = async () => {
        $('native-camera').disabled = true;
        try { await chooseMedia(await BallaghMedia.capture()); }
        catch (failure) {
            if (!/cancel/i.test(failure.message)) error(failure.message);
        } finally { $('native-camera').disabled = false; }
    };
    $('remove-evidence').onclick = () => chooseMedia(null);
    const zone = $('drop-zone');
    zone.ondragover = event => { event.preventDefault(); zone.classList.add('is-dragging'); };
    zone.ondragleave = event => { if (!zone.contains(event.relatedTarget)) zone.classList.remove('is-dragging'); };
    zone.ondrop = event => {
        event.preventDefault();
        zone.classList.remove('is-dragging');
        if (event.dataTransfer.files.length > 1) error('Choose one attachment.');
        else if (event.dataTransfer.files[0]) chooseMedia(event.dataTransfer.files[0]);
    };

    const pending = async () => account && (await drafts?.list(account))?.length;
    async function sync() {
        if (!account || !drafts) return;
        notes.disabled = true;
        try {
            const report = await drafts.sync(account, true);
            if (!report && await pending()) text('Report queued for upload.');
        } catch {
            text('Upload interrupted. Try again.');
            notes.hidden = false;
        } finally { notes.disabled = false; progress.hidden = true; }
    }
    notes.onclick = sync;
    window.addEventListener('ballagh-report-progress', event => {
        progress.hidden = false;
        if (event.detail < 1) progress.value = event.detail * 100;
        else progress.removeAttribute('value');
    });
    window.addEventListener('ballagh-report-synced', event => {
        text('Queued report submitted.');
        notes.hidden = true;
        const link = document.createElement('a');
        link.href = 'track.html?' + new URLSearchParams({view:'reports',id:event.detail});
        link.textContent = t('Track report');
        workStatus.append(' ',link);
    });
    $('save-draft').onclick = async () => {
        if (!account || !drafts) return text('Sign in to save a draft on this device.');
        $('save-draft').disabled = true;
        try {
            const record = {category:category?.key, priority:$('priority').value,
                description:$('description').value, governorate:$('governorate').value,
                lat:$('lat').value, lng:$('lng').value,
                attachment:file ? {name:file.name,type:file.type,data:await BallaghMedia.encode(file)} : null};
            await drafts.save(account,'draft',record);
            text('Draft saved on this device.');
        } catch { text('Could not save the draft on this device.'); }
        finally { $('save-draft').disabled = false; }
    };
    const deleteDraft = document.createElement('button');
    deleteDraft.type = 'button';
    deleteDraft.className = 'quiet';
    deleteDraft.textContent = t('Delete saved draft');
    $('save-draft').after(deleteDraft);
    deleteDraft.onclick = async () => {
        if (!account || !drafts) return;
        try {
            await drafts.remove(account, 'draft');
            text('Saved draft deleted.');
        } catch { text('Could not delete the saved draft.'); }
    };
    BallaghSession.ready.then(async ({user, unavailable}) => {
        const cached = unavailable && ApiClient.token() ? localStorage.getItem('currentUser') : null;
        const owner = user || (cached && JSON.parse(cached));
        if (!owner || !drafts) return;
        account = owner.id;
        if (unavailable) {
            $('full-name').value ||= owner.name || '';
            $('phone').value ||= owner.phone || '';
        }
        try {
            const record = await drafts.load(account,'draft');
            if (record && !$('description').value.trim()) {
                const categoryIndex = categories.findIndex(item => item.key === record.category);
                if (categoryIndex >= 0) $('service-options').children[categoryIndex]?.click();
                for (const id of ['priority','governorate','description','lat','lng']) $(id).value = record[id] || '';
                if (map && record.lat && record.lng) selectLocation([Number(record.lat),Number(record.lng)],true);
                if (record.attachment) {
                    const blob = await fetch(record.attachment.data).then(response => response.blob());
                    selectMedia(new File([blob],record.attachment.name,{type:record.attachment.type}));
                }
                text('Saved draft restored.');
                update();
            }
            if (await pending()) {
                notes.hidden = false;
                if (online()) await sync();
                else text('Report queued for upload.');
            }
        } catch { text('Could not restore the draft on this device.'); }
    });

    submitWith(async () => {
        if (!category) return error('Select issue type', $('service-options').firstElementChild);
        if (!file) return error('Upload image or video', $('mediaInput'));
        const data = payload();
        if (!data.lat || !data.lng) return error('Select location on map', $('locateBtn'));
        const publishToExplore = $('publish-explore').checked;
        const attachment = file;
        const key = [data.lat, data.lng, category.key].join('|');
        Object.assign(data, {
            title: category.key, issue: category.key, location: data.governorate,
            description: $('description').value.trim(), priority: $('priority').value,
            publishToExplore, publishExplorePhoto: $('publish-explore-photo').checked,
            mediaName: attachment.name, mediaType: attachment.type, mediaSize: attachment.size
        });
        if (publishToExplore && online() && checked !== key) {
            const params = new URLSearchParams({lat: data.lat, lng: data.lng, radius: '.2', category: data.issue, status: 'active'});
            const {incidents} = await ApiClient.request('/api/incidents/nearby?' + params, {cache: 'no-store', timeout: 4500})
                .catch(error => { if (error.status === 401 || error.status === 403) throw error; return {incidents: []}; });
            checked = key;
            if (incidents.length) {
                const link = document.createElement('a');
                link.textContent = t('Review nearby incident');
                link.href = 'incident.html?id=' + encodeURIComponent(incidents[0].id);
                link.target = '_blank';
                link.rel = 'noopener';
                suggestion.replaceChildren(t('A similar incident is nearby. Review it, or submit again if yours is different.'), ' ', link);
                suggestion.hidden = false;
                return;
            }
        }
        progress.hidden = false;
        progress.removeAttribute('value');
        try {
            data.mediaDataUrl = await BallaghMedia.encode(attachment);
            // The server takes contact details from the signed-in account for queued reports.
            delete data.name;
            delete data.phone;
            const serialized = JSON.stringify(data);
            if (submission?.serialized !== serialized) submission = {serialized, key:crypto.randomUUID()};
            if (!account || !drafts) {
                if (!online()) throw new Error('Sign in to save a report on this device.');
                const {report} = await ApiClient.createReport(data, {key: submission.key,
                    onProgress: fraction => { progress.value = fraction * 100; }});
                return report;
            }
            await drafts.enqueue(account, {key: submission.key, payload: data});
            text('Report queued for upload.');
            notes.hidden = false;
            if (online()) await sync();

        } finally {
            progress.hidden = true;
        }
    }, 'Report Submitted Successfully', 'Track report');
})();
