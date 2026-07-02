'use strict';

/**
 * Unit tier for the shared package: run the contract suites against the MOCKS.
 *
 * This proves two things at once:
 *  1. The `h5p-js-testing-shared` root export is consumable (imports resolve and the
 *     runner-agnostic contracts register cleanly).
 *  2. The generic mocks (`makeEventDispatcher`, `makePresaveStub`) honor the shared
 *     contract and are internally consistent — the exact modules the unit tier ships.
 *
 * The *same* contract suites run against the REAL H5P core JS in the integration tier
 * (tests/integration/real-fidelity.spec.js). If both pass, the mock is a faithful
 * stand-in; drift shows up as a failure in one tier.
 */

const { expect } = require('chai');
const {
  makeEventDispatcher,
  makePresaveStub,
  contracts
} = require('../..');

const ctx = { describe, it, expect };

describe('shared package — mock fidelity (unit tier)', function () {
  contracts.eventDispatcher(function () {
    const EventDispatcher = makeEventDispatcher();
    return new EventDispatcher();
  }, ctx);

  contracts.presave(function () {
    return makePresaveStub();
  }, ctx);
});

