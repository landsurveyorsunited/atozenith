// Client helpers for the admin area. The server decides who is an admin;
// this file only decides whether to show the button.

export const ADMIN_USERNAME = 'atozenith';

export async function isAdminUser() {
    try {
        const user = await window.websim?.getUser?.();
        return user?.username === ADMIN_USERNAME;
    } catch {
        return false;
    }
}

export async function adminFetch(path, { method = 'GET', body } = {}) {
    const res = await fetch(`/api/admin${path}`, {
        method,
        headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
}
