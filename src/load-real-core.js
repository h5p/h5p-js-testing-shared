'use strict';

/**
 * Resolve the REAL H5P core implementations for the integration / contract tier.
 *
 * Prefers the importable packages consumed as GitHub devDependencies:
 *   - `h5p-js-library`            → EventDispatcher / Event / XAPIEvent / Version
 *   - `h5p-editor-php-library`    → Presave
 *
 * Presence-gated: it never throws when a real source is absent. Instead it returns
 * `found` flags so integration tests can gate/skip — **soft-skip locally** (the real
 * deps may not be installed) and **hard-fail in CI** (this package's parity job
 * installs the pinned packages, so a missing dep there is a real failure).
 *
 * This intentionally consumes the versioned packages rather than path-loading raw
 * global-IIFE files: strictly more robust, no path/presence guessing. (The raw-path
 * loader still exists as the harness `loadScript` for callers that check out the PHP
 * repos directly.)
 *
 * @param {object} [opts]
 * @param {boolean} [opts.eventDispatcher=true] request the real EventDispatcher family
 * @param {boolean} [opts.presave=true] request the real Presave
 * @returns {{
 *   EventDispatcher?: Function, Event?: Function, XAPIEvent?: Function, Version?: Function,
 *   Presave?: Function,
 *   H5P?: object,
 *   found: { eventDispatcher: boolean, presave: boolean }
 * }}
 */
module.exports = function loadRealCore(opts) {
  const want = Object.assign({ eventDispatcher: true, presave: true }, opts || {});
  const result = { found: { eventDispatcher: false, presave: false } };

  if (want.eventDispatcher) {
    try {
      // eslint-disable-next-line global-require
      const core = require('h5p-js-library');
      result.EventDispatcher = core.EventDispatcher;
      result.Event = core.Event;
      result.XAPIEvent = core.XAPIEvent;
      result.Version = core.Version;
      // The real, mutated namespace. The global-IIFE dispatcher reads `H5P.Event`
      // dynamically off the global `H5P` at trigger time (its top-level `var H5P`
      // becomes global under `vm.runInThisContext`). Integration tests that also use
      // the mock harness (which reassigns `global.H5P` via `resetGlobals`) must restore
      // THIS namespace onto `global.H5P` before exercising the real dispatcher.
      result.H5P = core.H5P;
      result.found.eventDispatcher = typeof core.EventDispatcher === 'function';
    }
    catch (e) {
      // soft-skip: real core not installed in this context
    }
  }

  if (want.presave) {
    try {
      // eslint-disable-next-line global-require
      const editor = require('h5p-editor-php-library');
      result.Presave = editor.Presave;
      result.found.presave = typeof editor.Presave === 'function';
    }
    catch (e) {
      // soft-skip: real editor lib not installed in this context
    }
  }

  return result;
};

