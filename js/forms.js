// Site forms and public listings (server.js: /api/submit, /api/listings).
// <form data-submit="kind"> posts its named fields; <div data-listing="kind"> shows approved entries.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => { try { return /^https?:$/.test(new URL(u).protocol) ? u : ''; } catch { return ''; } };
const chip = (t) => `<span class="bg-gray-800 px-2 py-1 rounded">${esc(t)}</span>`;
const chips = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6).map(chip).join('');
const month = (d) => new Date(d + 'T12:00:00').toLocaleString(undefined, { month: 'short' }).toUpperCase();

const CARDS = {
    directory: (d) => `<div class="bg-gray-900/30 p-6 border border-gray-800 rounded hover:border-tech-blue/50 transition-colors" data-text="${esc([d.name, d.credential, d.states, d.license, d.specialties].join(' ').toLowerCase())}">
        <div class="flex justify-between items-start mb-2"><h3 class="font-bold text-lg">${esc(d.name)}</h3><span class="text-xs bg-gray-800 text-tech-blue px-2 py-1 rounded font-mono">${esc(d.credential)}</span></div>
        <div class="text-sm text-gray-400 mb-4 font-mono">${esc(d.states)}${d.license ? ' · Lic. ' + esc(d.license) : ''}</div>
        <div class="flex flex-wrap gap-2 text-xs">${chips(d.specialties)}</div>
        ${safeUrl(d.website) ? `<a href="${esc(d.website)}" target="_blank" rel="noopener nofollow" class="inline-block mt-4 text-xs font-mono uppercase text-tech-blue hover:text-white">Website ↗</a>` : ''}</div>`,
    mentor: (d) => `<div class="bg-gray-900/30 p-6 border border-gray-800 rounded" data-text="${esc([d.name, d.credential, d.states, d.specialties].join(' ').toLowerCase())}">
        <div class="flex justify-between items-start mb-2"><h3 class="font-bold text-lg">${esc(d.name)}</h3><span class="text-xs bg-gray-800 text-tech-blue px-2 py-1 rounded font-mono">${esc(d.credential)}</span></div>
        <div class="text-sm text-gray-400 mb-3 font-mono">${esc(d.states)}</div>
        <div class="flex flex-wrap gap-2 text-xs mb-3">${chips(d.specialties)}</div>
        ${d.note ? `<p class="text-sm text-gray-400">${esc(d.note)}</p>` : ''}</div>`,
    job: (d) => `<div class="flex flex-col md:flex-row justify-between items-start md:items-center p-6 border-b border-gray-800 hover:bg-gray-900/30 transition-colors">
        <div><h3 class="text-xl font-bold">${esc(d.title)}</h3><div class="text-tech-blue font-mono text-sm mb-1">${esc(d.company)}</div>
        <div class="text-gray-500 text-xs">${[d.location, d.type, d.pay].filter(Boolean).map(esc).join(' • ')} • posted ${new Date(d.at).toLocaleDateString()}</div>
        ${d.description ? `<p class="text-sm text-gray-400 mt-2 max-w-2xl">${esc(d.description)}</p>` : ''}</div>
        ${safeUrl(d.apply) ? `<a href="${esc(d.apply)}" target="_blank" rel="noopener nofollow" class="mt-4 md:mt-0 border border-gray-700 px-6 py-2 rounded text-xs font-mono uppercase hover:bg-white hover:text-black transition-colors">Apply ↗</a>` : ''}</div>`,
    event: (d) => `<div class="border border-gray-800 rounded-lg overflow-hidden flex flex-col md:flex-row">
        <div class="bg-gray-900 p-6 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-gray-800" style="min-width:150px">
            <span class="text-tech-blue font-bold font-mono text-lg">${month(d.starts)}</span><span class="text-4xl font-bold text-white my-2">${esc(d.starts.slice(8))}</span><span class="text-gray-500 text-sm">${esc(d.starts.slice(0, 4))}</span></div>
        <div class="p-6 flex-1 bg-black/50"><h3 class="text-2xl font-bold text-white mb-2">${esc(d.title)}</h3>
            ${d.description ? `<p class="text-gray-400 mb-4">${esc(d.description)}</p>` : ''}
            <div class="flex flex-wrap gap-4 text-xs font-mono text-tech-blue"><span>📍 ${esc(d.location)}</span>${d.format ? `<span>${esc(d.format)}</span>` : ''}${d.ends && d.ends !== d.starts ? `<span>through ${esc(d.ends)}</span>` : ''}
            ${safeUrl(d.url) ? `<a href="${esc(d.url)}" target="_blank" rel="noopener nofollow" class="hover:text-white">Event site ↗</a>` : ''}</div></div></div>`,
};

async function loadListing(el) {
    const kind = el.dataset.listing;
    try {
        const r = await fetch('/api/listings?kind=' + encodeURIComponent(kind));
        const { items = [] } = await r.json();
        el.innerHTML = items.length ? items.map(CARDS[kind]).join('') : `<p class="text-gray-500 font-mono text-sm">${esc(el.dataset.empty || 'Nothing listed yet.')}</p>`;
    } catch {
        el.innerHTML = '<p class="text-gray-500 font-mono text-sm">Couldn’t load the list. Try again later.</p>';
    }
    const filter = document.querySelector(`[data-filter-for="${kind}"]`);
    if (filter) filter.dispatchEvent(new Event('input'));
}

document.querySelectorAll('[data-listing]').forEach(loadListing);

document.querySelectorAll('[data-filter-for]').forEach((input) => {
    input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        document.querySelectorAll(`[data-listing="${input.dataset.filterFor}"] [data-text]`).forEach((card) => {
            card.hidden = !!q && !card.dataset.text.includes(q);
        });
    });
});

document.querySelectorAll('form[data-submit]').forEach((form) => {
    // Honeypot for bots; hidden from people and screen readers.
    form.insertAdjacentHTML('beforeend', '<input type="text" name="website_confirm" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">');
    const status = form.querySelector('[data-status]');
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const button = form.querySelector('[type=submit]');
        const data = Object.fromEntries([...new FormData(form)].filter(([k]) => k !== 'website_confirm').map(([k, v]) => [k, String(v)]));
        button.disabled = true;
        if (status) { status.textContent = 'Sending…'; status.className = 'text-sm font-mono text-gray-400'; }
        try {
            const r = await fetch('/api/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: form.dataset.submit, data, website_confirm: form.website_confirm.value }) });
            const out = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(out.error || 'Something went wrong. Try again.');
            form.reset();
            if (status) { status.textContent = form.dataset.thanks || (out.review ? 'Thanks. It will appear here once it has been reviewed.' : 'Thanks. Your message was received.'); status.className = 'text-sm font-mono text-green-400'; }
        } catch (err) {
            if (status) { status.textContent = err.message; status.className = 'text-sm font-mono text-red-400'; }
        } finally {
            button.disabled = false;
        }
    });
});
