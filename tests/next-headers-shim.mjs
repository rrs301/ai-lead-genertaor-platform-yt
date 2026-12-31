// Stand-in for next/headers in the node:test harness. Tests set the active
// workspace with globalThis.__freebuffCookies.set("flowmuse_workspace", id).
const store = new Map();

export async function cookies() {
  return {
    get: (name) => (store.has(name) ? { name, value: store.get(name) } : undefined),
    set: (name, value) => {
      store.set(name, value);
    },
    delete: (name) => store.delete(name),
  };
}

export function __setCookie(name, value) {
  store.set(name, value);
}

export function __clearCookies() {
  store.clear();
}

globalThis.__freebuffCookies = { set: __setCookie, clear: __clearCookies };
