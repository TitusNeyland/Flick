import type { Href } from 'expo-router';

// Typed-route generation on Windows keeps a trailing `/index` on index routes, so these
// runtime paths are declared here instead of relying on the generated union.
export const routes = {
  home: '/' as Href,
  timeline: '/timeline' as Href,
  collection: (id: string) => `/collection/${encodeURIComponent(id)}` as Href,
};
