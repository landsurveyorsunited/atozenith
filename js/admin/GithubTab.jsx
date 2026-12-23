import React, { useEffect, useRef } from 'react';
import { mountGithub } from './admin_github.js';

// Admin → GitHub. The panel itself is plain DOM (admin_github.js); this only gives it a home in the modal.
export function GithubTab() {
    const ref = useRef(null);
    useEffect(() => { mountGithub(ref.current); }, []);
    return <div ref={ref} className="gh-panel" />;
}
