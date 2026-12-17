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
    const clearRecord = name => transaction('readwrite', store => store.delete(name));
    function bucket(user, type) { return user + '/' + type; }

    async function save(user, type, value) {
        const name = bucket(user, type);
        const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, false, ['encrypt','decrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, new TextEncoder().encode(JSON.stringify(value)));
        await write(name, {key, iv, data, expires: Date.now() + 7 * 86400000});
    }
    async function load(user, type) {
        const name = bucket(user, type);
        const stored = await read(name);
        if (!stored) return null;
        if (Date.now() >= stored.expires) { await clearRecord(name); return null; }
        const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: stored.iv}, stored.key, stored.data);
        return JSON.parse(new TextDecoder().decode(plain));
    }
    let syncing;
    function sync(user) {
        return syncing ||= (async () => {
            if (!user || !navigator.onLine || window.BallaghPlatform?.connected === false) return;
            const pending = await load(user,'pending');
            if (!pending) return;
            const {report} = await ApiClient.createReport(pending.payload, {key: pending.key});
            await Promise.all([clearRecord(bucket(user,'pending')), clearRecord(bucket(user,'draft'))]);
            window.dispatchEvent(new CustomEvent('ballagh-report-synced', {detail: report.id}));
            return report;
        })().finally(() => { syncing = undefined; });
    }
    window.BallaghReportDrafts = {
        save, load, sync,
        remove: (user, type) => clearRecord(bucket(user,type)),
        clear: user => Promise.all(['draft','pending'].map(type => clearRecord(bucket(user,type))))
    };
    async function resume() {
        const session = await window.BallaghSession?.ready;
        if (session?.user?.id) await sync(session.user.id).catch(error =>
            window.dispatchEvent(new CustomEvent('ballagh-report-failed', {detail: error.message})));
    }
    for (const event of ['online','ballagh-foreground','ballagh-network']) window.addEventListener(event, resume);
    if (!document.getElementById('service-form') || document.body.dataset.service !== 'report') {
        document.addEventListener('DOMContentLoaded', resume);
    }
})();
