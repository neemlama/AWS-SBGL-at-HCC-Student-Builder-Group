import events from './scripts/events-plugin.mjs';

// Relative addresses, so the site works at neemlama.github.io/<repository>/ and on a domain of its own.
export default { base: './', plugins: [events()] };
