// Visible pages only. Queries, hashes, raw IPs and user agents are never sent in the body.
if (!window.__zenithTraffic) {
    window.__zenithTraffic = true;
    const tab = crypto.randomUUID();
    let lastView = '', lastSent = 0;
    function send(kind) {
        if (document.visibilityState !== 'visible') return;
        const path = location.pathname;
        const now = Date.now();
        if (kind === 'view' && path === lastView) return;
        if (kind === 'heartbeat' && now - lastSent < 15000) return;
        lastSent = now;
        if (kind === 'view') lastView = path;
        const body = JSON.stringify({ kind, path, tab, referrer: document.referrer });
        fetch('/api/traffic/hit', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
    }
    send('view');
    setInterval(() => send('heartbeat'), 30000);
    document.addEventListener('visibilitychange', () => send('heartbeat'));
    window.addEventListener('popstate', () => send('view'));
}
