'use strict';

/**
 * `h5p-js-testing-shared` — the shared, runner-agnostic H5P JS testing package.
 *
 * A plain npm (GitHub) dependency — NOT a real H5P library. Every legacy (global-IIFE)
 * content type dev-depends on this one package instead of copy-pasting a harness.
 *
 * Surface:
 *  - Structural core (factory bound to the consumer's library root):
 *      createHarness(libRoot) → { jQuery, LIB_ROOT, resetGlobals, loadScript, createTitle }
 *      registerDom(), createTitle()
 *  - Generic collaborator mocks (the unit-tier stubs, validated by the contracts):
 *      makeEventDispatcher(), makePresaveStub()
 *  - Shared contract suites (mock↔real parity tier), runner-agnostic factories:
 *      contracts.eventDispatcher(createDispatcher, ctx)
 *      contracts.presave(getPresave, ctx)
 *  - Real-implementation resolver for the integration tier:
 *      loadRealCore({ eventDispatcher?, presave? }) → { …, found }
 *
 * No test-runner dependency (Mocha/Chai/Sinon stay in the specs). jsdom + jQuery are
 * pulled lazily by `createHarness`, so importing this module for the mocks or contracts
 * never forces a DOM.
 *
 * Future: shared Playwright page-object models will be exposed from a dedicated subpath
 * (e.g. `h5p-js-testing-shared/playwright`) so the Node harness stays dependency-light.
 */

module.exports = {
  ...require('./src/harness'),
  ...require('./src/mocks'),
  loadRealCore: require('./src/load-real-core'),
  contracts: require('./src/contracts')
};

