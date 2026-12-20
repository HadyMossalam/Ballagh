(() => {
    if (!window.indexedDB || !crypto.subtle) return;
    let database;
    function open() {
        return database ||= new Promise((resolve, reject) => {
            const request = indexedDB.open('ballagh-report-work-v1', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('work');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }
    async function transaction(mode, action) {
        const db = await open();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction('work', mode);
            const request = action(transaction.objectStore('work'));
            transaction.oncomplete = () => resolve(request.result);
            transaction.onabort = () => reject(transaction.error);
        });
    }
    const read = name => transaction('readonly', store => store.get(name));
    const write = (name, value) => transaction('readwrite', store => store.put(value, name));
    const keys = () => transaction('readonly', store => store.getAllKeys());
    const clearRecord = name => transaction('readwrite', store => store.delete(name));
    function bucket(user, type) { return user + '/' + type; }

    async function save(user, type, value) {
        const name = bucket(user, type);
        const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, false, ['encrypt','decrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, new TextEncoder().encode(JSON.stringify(value)));
        await write(name, {key, iv, data, expires: type === 'draft' ? Date.now() + 7 * 86400000 : null});
    }
    async function load(user, type) {
        const name = bucket(user, type);
        const stored = await read(name);
        if (!stored) return null;
        if (type === 'draft' && stored.expires && Date.now() >= stored.expires) { await clearRecord(name); return null; }
        const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: stored.iv}, stored.key, stored.data);
        return JSON.parse(new TextDecoder().decode(plain));
    }
    const active = new Map();
    let retryTimer;
    let verificationFailures = 0;
    const connection = () => navigator.onLine && window.BallaghPlatform?.connected !== false;
    const notify = () => window.dispatchEvent(new Event('ballagh-queue-change'));
    function owner() {
        try { return ApiClient.token() && JSON.parse(localStorage.getItem('currentUser'))?.id; }
        catch { return null; }
    }
    async function list(user) {
        const prefix = bucket(user, 'pending:');
        const items = await Promise.all((await keys()).filter(key => key.startsWith(prefix))
            .map(key => load(user, key.slice(user.length + 1))));
        const legacy = await load(user, 'pending');
        if (legacy && !items.some(item => item?.key === legacy.key)) {
            items.push({...legacy, status: 'pending', attempts: 0, createdAt: 0});
        }
        return items.filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);
    }
    async function enqueue(user, entry) {
        const type = 'pending:' + entry.key;
        if (!await load(user, type)) {
            await save(user, type, {...entry, status: 'pending', attempts: 0, createdAt: Date.now()});
        }
        notify();
    }
    function sync(user, manual = false) {
        if (!user || !connection() || owner() !== user) return Promise.resolve();
        if (active.has(user)) return active.get(user);
        const run = async () => {
            if (owner() !== user || !connection()) return;
            const items = await list(user);
            if (!items.length) return;
            let verified;
            try {
                ({user: verified} = await ApiClient.me());
                verificationFailures = 0;
            } catch (error) {
                if ((!error.status || error.status >= 500 || error.status === 429) && verificationFailures < 5) {
                    clearTimeout(retryTimer);
                    retryTimer = setTimeout(resume, 3000 * 2 ** verificationFailures++);
                }
                throw error;
            }
            if (verified?.id !== user || owner() !== user) return;
            let last;
            let nextDelay = Infinity;
            for (const item of items) {
                if (owner() !== user || !connection()) break;
                if (!manual && item.status === 'failed') continue;
                if (!manual && item.nextAt > Date.now()) {
                    nextDelay = Math.min(nextDelay, item.nextAt - Date.now());
                    continue;
                }
                const type = 'pending:' + item.key;
                await save(user, type, {...item, status: 'uploading'});
                notify();
                try {
                    const {report} = await ApiClient.createReport(item.payload, {key: item.key,
                        onProgress: progress => window.dispatchEvent(new CustomEvent('ballagh-report-progress', {detail: progress}))});
                    if (!report?.id) throw new Error('The server did not confirm the report.');
                    await clearRecord(bucket(user, type));
                    if ((await load(user, 'pending'))?.key === item.key) await clearRecord(bucket(user, 'pending'));
                    await save(user, 'last-sync', {time: Date.now()});
                    last = report;
                    window.dispatchEvent(new CustomEvent('ballagh-report-synced', {detail: report.id}));
                } catch (error) {
                    if (error.status === 401) {
                        await save(user, type, {...item, status: 'pending', error: 'Sign in to finish synchronization.'});
                        throw error;
                    }
                    const attempts = (item.attempts || 0) + 1;
                    const temporary = !error.status || error.status === 429 || error.status >= 500;
                    const delay = Math.min(120000, 3000 * 2 ** attempts);
                    const retry = temporary && attempts < 5;
                    await save(user, type, {...item, attempts, status: retry ? 'pending' : 'failed',
                        nextAt: retry ? Date.now() + delay : null,
                        error: temporary ? 'Upload interrupted. Try again.' : 'The server rejected this report.'});
                    if (retry) nextDelay = Math.min(nextDelay, delay);
                } finally { notify(); }
            }
            if (Number.isFinite(nextDelay)) {
                clearTimeout(retryTimer);
                retryTimer = setTimeout(resume, nextDelay);
            }
            return last;
        };
        const operation = (navigator.locks ? navigator.locks.request('ballagh-report-sync:' + user, run) : run())
            .finally(() => active.delete(user));
        active.set(user, operation);
        return operation;
    }
    window.BallaghReportDrafts = {
        save, load, enqueue, list, sync,
        savePublic: (query, incidents) => write('public-incidents', {query, incidents, time: Date.now()}),
        async loadPublic(query) {
            const record = await read('public-incidents');
            return record?.query === query && Date.now() - record.time < 86400000 ? record.incidents : null;
        },
        async cancel(user, key, edit = false) {
            const run = async () => {
                const item = (await list(user)).find(record => record.key === key);
                if (!item || item.status === 'uploading' || (edit && (item.attempts || await load(user, 'draft')))) return false;
                if (edit) {
                    const report = item.payload;
                    await save(user, 'draft', {
                        category: report.issue, description: report.description, priority: report.priority,
                        governorate: report.governorate, lat: report.lat, lng: report.lng,
                        attachment: report.mediaDataUrl ? {name: report.mediaName, type: report.mediaType, data: report.mediaDataUrl} : null
                    });
                }
                await clearRecord(bucket(user, 'pending:' + key));
                if ((await load(user, 'pending'))?.key === key) await clearRecord(bucket(user, 'pending'));
                notify();
                return true;
            };
            if (active.has(user)) return;
            return navigator.locks ? navigator.locks.request('ballagh-report-sync:' + user, run) : run();
        },
        remove: (user, type) => clearRecord(bucket(user, type)),
        clear: async user => {
            await Promise.all((await keys()).filter(key => key.startsWith(user + '/')).map(clearRecord));
        }
    };
    async function resume() {
        const user = owner();
        if (user) await sync(user).catch(error =>
            window.dispatchEvent(new CustomEvent('ballagh-report-failed', {detail: error.status})));
    }
    for (const event of ['online','ballagh-foreground','ballagh-network']) window.addEventListener(event, resume);
    document.addEventListener('DOMContentLoaded', async () => {
        const session = await window.BallaghSession?.ready;
        if (session?.user) await resume();
        notify();
    });
})();
