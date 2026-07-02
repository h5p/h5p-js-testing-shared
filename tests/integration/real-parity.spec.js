'use strict';

/**
 * Integration / contract tier for the shared package: run the contract suites against
 * the REAL H5P core JS (resolved by `loadRealCore`).
 *
 * This is the OTHER half of the mock↔real parity loop. `tests/unit/mock-parity.spec.js`
 * runs the same contracts against the mocks; this file runs them against the real
 * implementations. If both tiers pass, the mock is a faithful stand-in and any drift in
 * the real core surfaces here. This package is the single, central home for that check —
 * content types consume the mocks via this package and trust the guarantee.
 *
 * Presence policy:
 *  - **soft-skip locally** — the real packages may not be installed on a dev box, so a
 *    normal `npm run test:integration` skips cleanly when they are absent.
 *  - **hard-fail in CI** — CI installs the pinned real packages (`h5p-js-library`,
 *    `h5p-editor-php-library`); if they don't resolve there the net has silently rotted,
 *    so we fail instead of skip. Gated on `process.env.CI`.
 */

const { expect } = require('chai');
const { contracts, loadRealCore } = require('../..');

const ctx = { describe, it, expect };
const real = loadRealCore({ eventDispatcher: true, presave: true });
const mustHaveReal = !!process.env.CI;

describe('shared package — REAL core parity (integration tier)', function () {
  before(function () {
    const missing = !real.found.eventDispatcher || !real.found.presave;
    if (missing) {
      if (mustHaveReal) {
        throw new Error(
          'Real H5P core did not resolve but CI requires it. ' +
          'Install the pinned packages (h5p-js-library, h5p-editor-php-library). ' +
          'found=' + JSON.stringify(real.found)
        );
      }
      // Local, real core absent → skip the whole tier cleanly.
      this.skip();
    }
  });

  // The real global-IIFE dispatcher reads `H5P.Event` off the global `H5P` at trigger
  // time; keep the real namespace installed so the contract exercises the real path.
  beforeEach(function () {
    if (real.H5P) {
      global.H5P = real.H5P;
    }
  });

  contracts.eventDispatcher(function () {
    return new real.EventDispatcher();
  }, ctx);

  contracts.presave(function () {
    return real.Presave;
  }, ctx);
});

