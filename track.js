document.addEventListener("DOMContentLoaded", async () => {
    const loading = window.BallaghLoading?.skeleton('Loading tracking…');
    document.getElementById('track-network-status')?.after(...(loading ? [loading] : []));
    const requestsKey = "assistanceRequests";
    const reportsKey = "issueReports";
    const session = await BallaghSession.ready;
    let currentUser = session.user;
    if (!currentUser && session.unavailable && ApiClient.token()) {
        try { currentUser = JSON.parse(localStorage.getItem('currentUser')); } catch { /* Invalid local session hint. */ }
    }
    if (!currentUser) { loading?.remove(); return; }
    const isAdmin = session.user?.role === "admin";
    if (isAdmin) {
        const userMode = document.createElement('button');
        userMode.className = 'mode-btn active';
        userMode.type = 'button';
        userMode.dataset.view = 'userView';
        userMode.textContent = 'My requests';
        document.querySelector('.mode-switch').prepend(userMode);
    }

    const sampleReports = [];
    const recordsByType = new Map();
    const t = key => window.BallaghPreferences?.t(key) || key;
    let selectedKind = new URLSearchParams(location.search).get('view') || 'all';
    let selectedStatus = 'all';

    function readRecords(key, fallback = []) {
        return recordsByType.get(key) || fallback;
    }

    function looksCorruptedArabic(value) {
        const text = String(value || "").trim();
        return /\?{3,}/.test(text);
    }

    function saveRecords(key, records) {
        recordsByType.set(key, records);
    }

    function mergeLocalReportMedia(backendReports) {
        let localReports = [];
        try { localReports = JSON.parse(localStorage.getItem(reportsKey) || "[]"); } catch { /* Old offline evidence. */ }
        if (!Array.isArray(localReports)) localReports = [];
        const localById = new Map(localReports.map((report) => [report.id, report]));

        return backendReports.map((report) => {
            const local = localById.get(report.id);
            if (!local) return report;

            return {
                ...report,
                mediaId: local.mediaId || report.mediaId || "",
                mediaSize: local.mediaSize || report.mediaSize || 0,
                mediaDataUrl: local.mediaDataUrl || report.mediaDataUrl || "",
                mediaName: report.mediaName || local.mediaName || "",
                mediaType: report.mediaType || local.mediaType || ""
            };
        });
    }

    function escapeHtml(value) {
        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function buildMapLink(item) {
        if (item.mapLink) {
            try {
                const url = new URL(item.mapLink);
                if (url.protocol === 'https:') return url.href;
            } catch { /* Fall back to coordinates. */ }
        }
        return item.lat && item.lng ? 'https://www.google.com/maps?' + new URLSearchParams({q: item.lat + ',' + item.lng}) : "";
    }

    function safeMediaDataUrl(item) {
        const url = String(item.mediaDataUrl || "");
        const type = String(item.mediaType || "");
        const isImage = type.startsWith("image/") && url.startsWith("data:image/");
        const isVideo = type.startsWith("video/") && url.startsWith("data:video/");
        return isImage || isVideo ? url : "";
    }

    function openReportMediaDb() {
        return new Promise((resolve, reject) => {
            if (!window.indexedDB) {
                resolve(null);
                return;
            }

            const request = indexedDB.open("balaghReportMedia", 1);
            request.onupgradeneeded = () => {
                request.result.createObjectStore("files", { keyPath: "id" });
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async function mediaUrlForItem(item) {
        const dataUrl = safeMediaDataUrl(item);
        if (dataUrl) return dataUrl;
        if (!item.mediaId) return "";

        const db = await openReportMediaDb();
        if (!db) return "";

        return new Promise((resolve) => {
            const transaction = db.transaction("files", "readonly");
            const request = transaction.objectStore("files").get(item.mediaId);
            request.onsuccess = () => {
                const record = request.result;
                resolve(record && record.file ? URL.createObjectURL(record.file) : "");
            };
            request.onerror = () => resolve("");
        });
    }

    function itemKind(item) {
        return item.type === "Report" ? "reports" : "requests";
    }

    function itemCategory(item) {
        return item.type === "Report"
            ? item.issue || item.title || "Other Reports"
            : item.service || item.title || "Other Requests";
    }

    function groupByCategory(items) {
        return items.reduce((groups, item) => {
            const category = itemCategory(item);
            if (!groups[category]) groups[category] = [];
            groups[category].push(item);
            return groups;
        }, {});
    }

    async function hydrateFromBackend() {
        if (typeof ApiClient === "undefined" || window.location.protocol === "file:" || !ApiClient.token()) return;

        try {
            if (session.unavailable || !navigator.onLine) throw new Error('Offline');
            const data = isAdmin ? await ApiClient.adminTrack() : await ApiClient.myTrack();
            saveRecords(requestsKey, data.requests || []);
            saveRecords(reportsKey, mergeLocalReportMedia(data.reports || []));
            document.getElementById('track-network-status').hidden = true;
            if (!isAdmin) {
                const summaries = items => (items || []).map(({id, title, issue, service, status, createdAt, updatedAt}) =>
                    ({id, title, issue, service, status, createdAt, updatedAt, userId: currentUser.id}));
                window.BallaghReportDrafts?.save(currentUser.id, 'tracking', {
                    requests: summaries(data.requests), reports: summaries(data.reports)
                }).catch(() => {});
            }
        } catch (error) {
            const status = document.getElementById('track-network-status');
            const permitted = !isAdmin && error.status !== 401 && error.status !== 403;
            const saved = permitted && await window.BallaghReportDrafts?.load(currentUser.id, 'tracking').catch(() => null);
            if (saved) {
                saveRecords(requestsKey, saved.requests);
                saveRecords(reportsKey, saved.reports);
            }
            status.textContent = t(saved ? 'Showing saved tracking summaries. Reconnect for live updates.' : 'Tracking is unavailable. Reconnect and try again.');
            status.hidden = false;
        }
    }

    function normalizeRequest(request) {
        return {
            ...request,
            type: "Request",
            title: request.service || request.title || "Roadside Assistance",
            description: request.address || "Roadside assistance request",
            location: request.governorate || request.location || "Unknown",
            contact: request.phone || request.contact || "Not provided",
            status: request.status || "Pending"
        };
    }

    function getRequests() {
        return readRecords(requestsKey).map(normalizeRequest);
    }

    function getReports(includeSamples = false) {
        return readRecords(reportsKey, includeSamples ? sampleReports : []);
    }

    function belongsToCurrentUser(item) {
        if (!currentUser) return false;
        return item.userId === currentUser.id ||
            String(item.email || "").toLowerCase() === currentUser.email.toLowerCase() ||
            item.phone === currentUser.phone ||
            item.contact === currentUser.phone;
    }

    function getAllItems() {
        const items = [...getRequests(), ...getReports(isAdmin)];
        const visibleItems = isAdmin ? items : items.filter(belongsToCurrentUser);

        return visibleItems.sort((a, b) => {
            return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
        });
    }

    function statusClass(status) {
        return status === "Finished" ? "status-finished" : "status-pending";
    }

    function formatPrice(price) {
        return price === "dynamic" ? "Dynamic pricing" : `${price || 0} EGP`;
    }

    function submittedBy(item) {
        return item.name || item.userName || item.fullName || "Unknown user";
    }

    function hasUploadedMedia(item) {
        return item.type === "Report" && Boolean(item.mediaName || item.mediaId || safeMediaDataUrl(item));
    }

    async function hydrateMediaBlocks(container, items) {
        const mediaBlocks = Array.from(container.querySelectorAll("[data-report-media-id]"));

        await Promise.all(mediaBlocks.map(async (block) => {
            const item = items.find((candidate) => candidate.id === block.dataset.reportMediaId);
            if (!item) return;

            const mediaUrl = await mediaUrlForItem(item);
            if (!mediaUrl) {
                block.innerHTML = `
                    <div class="media-unavailable">
                        <strong>${escapeHtml(item.mediaName || "Uploaded file")}</strong>
                        <span>Preview is only available in the browser that submitted this report, or for small uploaded files.</span>
                    </div>
                `;
                return;
            }

            block.innerHTML = String(item.mediaType || "").startsWith("video/")
                ? `<video src="${escapeHtml(mediaUrl)}" controls></video>`
                : `<img src="${escapeHtml(mediaUrl)}" alt="Report upload">`;
        }));
    }

    function renderSummary() {
        const items = getAllItems();
        const pending = items.filter((item) => item.status !== "Finished").length;
        const finished = items.filter((item) => item.status === "Finished").length;

        document.getElementById("totalCount").innerText = items.length;
        document.getElementById("pendingCount").innerText = pending;
        document.getElementById("finishedCount").innerText = finished;
        document.getElementById("requestCount").innerText = getRequests().length;
        document.getElementById("reportCount").innerText = getReports(true).length;
        document.getElementById('allTabCount').textContent = items.length;
        document.getElementById('reportsTabCount').textContent = items.filter(item => item.type === 'Report').length;
        document.getElementById('requestsTabCount').textContent = items.filter(item => item.type === 'Request').length;
    }

    function renderUserItems() {
        const container = document.getElementById("userItems");
        const params = new URLSearchParams(location.search);
        const requestedId = params.get('id');
        const items = getAllItems().filter(item => {
            if (requestedId && item.id !== requestedId) return false;
            if (selectedKind === 'reports' && item.type !== 'Report') return false;
            if (selectedKind === 'requests' && item.type !== 'Request') return false;
            const status = String(item.status || 'Pending').toLowerCase();
            if (selectedStatus === 'active') return !['finished', 'completed'].includes(status);
            if (selectedStatus === 'pending') return status === 'pending';
            if (selectedStatus === 'progress') return ['in progress', 'accepted', 'assigned', 'on the way'].includes(status);
            if (selectedStatus === 'completed') return ['finished', 'completed'].includes(status);
            return true;
        });

        if (!items.length) {
            container.innerHTML = `<div class="empty-state">${escapeHtml(t('No requests match these filters.'))}</div>`;
            return;
        }

        const reports = items.filter((item) => item.type === "Report");
        const requests = items.filter((item) => item.type === "Request");

        container.innerHTML = [
            renderGroupedUserSection("Reports", reports),
            renderGroupedUserSection("Requests", requests)
        ].join("");
        hydrateMediaBlocks(container, reports);
        for (const disclosure of container.querySelectorAll('[data-track-history]')) {
            const item = items.find(item => item.id === disclosure.dataset.trackHistory);
            disclosure.addEventListener('toggle', () => {
                if (disclosure.open && !disclosure.querySelector('li')) populateTimeline(disclosure.querySelector('ol'), item);
            });
            if (requestedId) disclosure.open = true;
        }
    }

    function renderGroupedUserSection(label, items) {
        if (!items.length) return "";
        const groups = groupByCategory(items);

        return `
            <section class="track-group">
                <h3>${label}</h3>
                ${Object.entries(groups).map(([category, categoryItems]) => `
                    <div class="type-group">
                        <div class="type-heading">
                            <span>${escapeHtml(category)}</span>
                            <strong>${categoryItems.length}</strong>
                        </div>
                        <div class="item-list">
                            ${categoryItems.map(renderTrackCard).join("")}
                        </div>
                    </div>
                `).join("")}
            </section>
        `;
    }

    function renderTrackCard(item) {
        const mapLink = buildMapLink(item);
        const description = looksCorruptedArabic(item.description)
            ? "This old description was saved before UTF-8 was fixed. Please resubmit it."
            : item.description;

        return `
            <article class="track-card">
                <div class="card-top">
                    <span class="type-label"><span class="track-kind-icon" aria-hidden="true">${item.type === 'Report' ? '!' : '+'}</span> ${escapeHtml(item.type)} · ${escapeHtml(item.id)}</span>
                    <span class="status-badge ${statusClass(item.status)}">${escapeHtml(item.status)}</span>
                </div>
                <h3>${escapeHtml(item.title)}</h3>
                <p class="meta">${escapeHtml(description)}</p>
                ${item.tow ? `<p class="meta"><span data-i18n>Destination address</span> · ${escapeHtml(item.tow.destination.address)} · ${escapeHtml((item.tow.distanceMeters / 1000).toFixed(2))} km</p>` : ""}
                ${item.provider ? `<p class="meta"><span data-i18n>Provider</span> · ${escapeHtml(item.provider)}</p>` : ""}
                ${hasUploadedMedia(item) ? `
                    <div class="track-media" data-report-media-id="${escapeHtml(item.id)}">
                        <div class="media-loading">Loading uploaded media...</div>
                    </div>
                ` : ""}
                <div class="meta-grid">
                    <div class="meta-box">
                        <span>ID</span>
                        <strong>${escapeHtml(item.id)}</strong>
                    </div>
                    <div class="meta-box">
                        <span>Location</span>
                        <strong>${mapLink ? `<a class="map-link" href="${escapeHtml(mapLink)}" target="_blank" rel="noopener">${escapeHtml(item.location)}</a>` : escapeHtml(item.location)}</strong>
                    </div>
                    <div class="meta-box">
                        <span>Date</span>
                        <strong>${escapeHtml(item.createdAt || "—")}</strong>
                    </div>
                    <div class="meta-box">
                        <span>Contact</span>
                        <strong>${escapeHtml(item.contact)}</strong>
                    </div>
                </div>
                <details class="track-timeline" data-track-history="${escapeHtml(item.id)}">
                    <summary>${escapeHtml(t('Status timeline'))}</summary>
                    <ol></ol>
                </details>
            </article>
        `;
    }

    function getAdminPartRecords(part) {
        if (!isAdmin) return [];
        return part === "reports" ? getReports(true) : getRequests();
    }

    function renderAdminItems(part = "requests") {
        const container = document.getElementById("adminItems");
        const title = document.getElementById("adminListTitle");
        const items = getAdminPartRecords(part);

        title.innerText = part === "reports" ? "Issue Reports" : "Roadside Requests";

        if (!items.length) {
            container.innerHTML = `<div class="empty-state">No ${part} found.</div>`;
            document.getElementById("detailPanel").innerHTML =
                `<p class="empty-detail">Select a request or report to see details.</p>`;
            return;
        }

        const groups = groupByCategory(items);
        container.innerHTML = Object.entries(groups).map(([category, categoryItems]) => `
            <section class="admin-type-group">
                <div class="type-heading">
                    <span>${escapeHtml(category)}</span>
                    <strong>${categoryItems.length}</strong>
                </div>
                ${categoryItems.map((item) => `
                    <button class="admin-item" type="button" data-id="${escapeHtml(item.id)}" data-kind="${itemKind(item)}">
                        <div class="admin-item-row">
                            <strong>${escapeHtml(item.title)}</strong>
                            <span class="status-badge ${statusClass(item.status)}">${escapeHtml(item.status)}</span>
                        </div>
                        <p class="meta">${escapeHtml(submittedBy(item))} | ${escapeHtml(item.location)}</p>
                        <p class="meta small-meta">${escapeHtml(item.id)}</p>
                    </button>
                `).join("")}
            </section>
        `).join("");

        document.querySelectorAll(".admin-item").forEach((button) => {
            button.addEventListener("click", () => {
                document.querySelectorAll(".admin-item").forEach((item) => {
                    item.classList.remove("active");
                });
                button.classList.add("active");

                const selected = items.find((item) => item.id === button.dataset.id);
                renderDetail(selected);
            });
        });
    }

    async function renderDetail(item) {
        const panel = document.getElementById("detailPanel");
        const mapLink = buildMapLink(item);
        const safeMediaUrl = await mediaUrlForItem(item);
        const description = looksCorruptedArabic(item.description)
            ? "This old description was saved before UTF-8 was fixed. Please resubmit it."
            : item.description;
        const mediaBlock = item.type === "Report" && safeMediaUrl
            ? `<div class="media-detail">
                    ${String(item.mediaType || "").startsWith("video/")
                        ? `<video src="${escapeHtml(safeMediaUrl)}" controls></video>`
                        : `<img src="${escapeHtml(safeMediaUrl)}" alt="Report upload">`}
               </div>`
            : item.type === "Report" && item.mediaName
                ? `<div class="media-unavailable detail-media-unavailable">
                        <strong>${escapeHtml(item.mediaName)}</strong>
                        <span>Preview is only available in the browser that submitted this report, or for small uploaded files.</span>
                   </div>`
            : "";

        panel.innerHTML = `
            <h2>${escapeHtml(item.title)}</h2>
            <span class="status-badge ${statusClass(item.status)}">${escapeHtml(item.status)}</span>
            ${mediaBlock}

            <div class="detail-list">
                <div class="detail-row">
                    <span>ID</span>
                    <strong>${escapeHtml(item.id)}</strong>
                </div>
                <div class="detail-row">
                    <span>Type</span>
                    <strong>${escapeHtml(item.type)}</strong>
                </div>
                <div class="detail-row">
                    <span>Submitted By</span>
                    <strong>${escapeHtml(submittedBy(item))}</strong>
                </div>
                <div class="detail-row">
                    <span>Description</span>
                    <strong>${escapeHtml(description)}</strong>
                </div>
                <div class="detail-row">
                    <span>Location</span>
                    <strong>${mapLink ? `<a class="map-link" href="${escapeHtml(mapLink)}" target="_blank" rel="noopener">Open Map Location</a>` : escapeHtml(item.location)}</strong>
                </div>
                <div class="detail-row">
                    <span>Contact</span>
                    <strong>${escapeHtml(item.contact)}</strong>
                </div>
                ${item.type === "Request" ? `
                    <div class="detail-row">
                        <span>Payment</span>
                        <strong>${escapeHtml(item.paymentMethod || "Not selected")}</strong>
                    </div>
                    <div class="detail-row">
                        <span>Price</span>
                        <strong>${escapeHtml(formatPrice(item.price))}</strong>
                    </div>
                ` : ""}
                ${item.type === "Report" ? `
                    <div class="detail-row">
                        <span>Priority</span>
                        <strong>${escapeHtml(item.priority || "Not selected")}</strong>
                    </div>
                    <div class="detail-row">
                        <span>Uploaded File</span>
                        <strong>${escapeHtml(item.mediaName || "No file name")}</strong>
                    </div>
                ` : ""}
                <div class="detail-row">
                    <span>Date</span>
                    <strong>${escapeHtml(item.createdAt || "—")}</strong>
                </div>
            </div>

            <section class="track-timeline" aria-label="${escapeHtml(t('Status timeline'))}">
                <h3>${escapeHtml(t('Status timeline'))}</h3>
                <ol data-track-events></ol>
            </section>
            <div class="detail-actions">
                <button class="status-action" type="button" data-status="Pending" data-type="${escapeHtml(item.type)}" data-id="${escapeHtml(item.id)}">Mark Pending</button>
                <button class="status-action" type="button" data-status="Finished" data-type="${escapeHtml(item.type)}" data-id="${escapeHtml(item.id)}">Mark Finished</button>
            </div>
        `;

        panel.querySelectorAll(".status-action").forEach((button) => {
            button.addEventListener("click", () => {
                updateItemStatus(button.dataset.type, button.dataset.id, button.dataset.status);
            });
        });
        await populateTimeline(panel.querySelector('[data-track-events]'), item);
    }

    async function populateTimeline(history, item) {
        const timeline = (title, date, state) => {
            const event = document.createElement('li');
            const label = document.createElement('strong');
            label.textContent = t(title);
            const when = document.createElement('small');
            when.textContent = [date, state ? t(state) : ''].filter(Boolean).join(' · ');
            event.append(label, when);
            return event;
        };
        if (item.createdAt) history.append(timeline('Submitted', item.createdAt));
        history.append(timeline('Current status', '', item.status));
        try {
            const {events} = await ApiClient.trackEvents(itemKind(item), item.id);
            if (!history.isConnected || !events.length) return;
            history.replaceChildren(...events.map(event => timeline(event.title, event.date, event.message.split(' · ').at(-1))));
        } catch { /* Keep the submitted date and known current status. */ }
    }

    function rerenderCurrentAdminPart() {
        const activePart = document.querySelector(".part-btn.active").dataset.adminPart;
        renderSummary();
        renderUserItems();
        renderAdminItems(activePart);
    }

    window.updateItemStatus = async function(type, id, status) {
        if (!isAdmin) {
            alert("Admin access only.");
            return;
        }

        const key = type === "Report" ? reportsKey : requestsKey;
        const records = readRecords(key, type === "Report" ? sampleReports : []);
        const updated = records.map((item) => {
            return item.id === id ? { ...item, status } : item;
        });

        try {
            if (typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token()) {
                await ApiClient.updateItemStatus(type === "Report" ? "reports" : "requests", id, status);
            }
            saveRecords(key, updated);
            rerenderCurrentAdminPart();
        } catch (error) {
            alert(error.message);
        }
    };

    document.querySelectorAll(".mode-btn").forEach((button) => {
        if (button.dataset.view === "adminView" && !isAdmin) {
            button.style.display = "none";
        }

        button.addEventListener("click", () => {
            if (button.dataset.view === "adminView" && !isAdmin) {
                alert("Admin access only.");
                return;
            }

            document.querySelectorAll(".mode-btn").forEach((btn) => btn.classList.remove("active"));
            document.querySelectorAll(".track-view").forEach((view) => view.classList.remove("active"));

            button.classList.add("active");
            document.getElementById(button.dataset.view).classList.add("active");
        });
    });
    document.querySelectorAll('[data-kind]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.kind === selectedKind));
        button.addEventListener('click', () => {
            selectedKind = button.dataset.kind;
            document.querySelectorAll('[data-kind]').forEach(node => node.setAttribute('aria-pressed', String(node === button)));
            renderUserItems();
        });
    });
    document.querySelectorAll('[data-status-filter]').forEach(button => button.addEventListener('click', () => {
        selectedStatus = button.dataset.statusFilter;
        document.querySelectorAll('[data-status-filter]').forEach(node => node.setAttribute('aria-pressed', String(node === button)));
        renderUserItems();
    }));

    document.querySelectorAll(".part-btn").forEach((button) => {
        button.addEventListener("click", () => {
            document.querySelectorAll(".part-btn").forEach((btn) => btn.classList.remove("active"));
            button.classList.add("active");
            renderAdminItems(button.dataset.adminPart);
        });
    });

    if (!isAdmin) {
        document.getElementById("adminView").style.display = "none";
    }

    await hydrateFromBackend();
    loading?.remove();
    renderSummary();
    renderUserItems();
    renderAdminItems("requests");
    window.addEventListener('ballagh-report-synced', async () => {
        await hydrateFromBackend();
        renderSummary();
        renderUserItems();
    });
});
