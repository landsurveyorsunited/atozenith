// Loads one passport tool (?t=slug) from /api/passport-tools into the frame.
// When the admin requires Passport for tools, a signed-out visitor sees a sign-in button instead.
const slug = new URLSearchParams(location.search).get('t') || '';
const frame = document.getElementById('frame');
const nameEl = document.getElementById('name');
const missing = document.getElementById('missing');

function showMissing() {
    frame.hidden = true;
    missing.hidden = false;
    nameEl.textContent = '';
}

function showSignIn(signIn) {
    frame.hidden = true;
    nameEl.textContent = '';
    const button = document.createElement('button');
    button.textContent = 'Sign in with Passport to open this tool';
    button.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);font:12px monospace;text-transform:uppercase;letter-spacing:.1em;color:#f59e0b;background:#000;border:1px solid #f59e0b;padding:12px 18px;border-radius:6px;cursor:pointer';
    button.onclick = () => signIn();
    document.body.appendChild(button);
}

function loadTool() {
    fetch('/api/passport-tools/' + slug)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((tool) => {
            document.title = tool.name;
            nameEl.textContent = tool.name;
            const live = tool.mode === 'embed' && /^https:\/\//.test(tool.embed_url || '');
            frame.src = live ? tool.embed_url : '/api/passport-tools/' + slug + '/';
        })
        .catch(showMissing);
}

async function start() {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return showMissing();
    const session = await import('/js/passport-session.js');
    const config = await session.getConfig();
    if (config.requirePassportForTools && !session.readSignedIn()) return showSignIn(session.signInWithPassport);
    loadTool();
}

start();
