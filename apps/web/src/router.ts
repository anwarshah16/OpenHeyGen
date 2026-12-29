/** Hash routes, because GitHub Pages cannot rewrite paths. An empty one is the public page, the app starts at home. */
import { useSyncExternalStore } from 'react';
export interface Route { page: string; id: string | null; query: URLSearchParams }
const read = () => location.hash || '#/';
function safeDecode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}
export function parseRoute(hash: string): Route {
  const [path = '', q = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page = '', id] = path.split('/');
  // Existing links open the workspace tool or account directly.
  if (page==='platform' && id==='mcp') return {page:'mcp',id:null,query:new URLSearchParams(q)};
  if (page==='pricing' || (page==='platform' && id==='pricing')) return {page:'account',id:null,query:new URLSearchParams(q)};
  // These tools already have full workspaces. Render those directly so reload,
  // history, keyboard shortcuts and the normal file pickers all behave alike.
  if (page === 'platform' && id === 'templates') {
    const query = new URLSearchParams(q);
    if (!query.has('tab')) query.set('tab', 'recommended');
    return { page: 'templates', id: null, query };
  }
  if (page === 'tool' && (id === 'powerpoint-to-video' || id === 'ai-podcast-generator'))
    return { page: id === 'powerpoint-to-video' ? 'slides' : 'podcast', id: null, query: new URLSearchParams(q) };
  return { page: page || 'landing', id: id ? safeDecode(id) : null, query: new URLSearchParams(q) };
}
function subscribe(onChange: () => void) {
  // Back can restore the previous URL before the queued hashchange fires.
  addEventListener('popstate', onChange);
  addEventListener('hashchange', onChange);
  return () => {
    removeEventListener('popstate', onChange);
    removeEventListener('hashchange', onChange);
  };
}
export function useRoute(): Route { return parseRoute(useSyncExternalStore(subscribe, read)); }
/** go('studio/abc'), go('settings') */
export function go(path: string): void { location.hash = `#/${path}`; }
