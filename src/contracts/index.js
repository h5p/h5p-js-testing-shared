'use strict';

/**
 * Barrel for the shared, runner-agnostic contract suites.
 *
 * Each export is a factory `(getImpl, { describe, it, expect }) => void` that registers
 * the shared assertions against whatever implementation is supplied — the mock (unit
 * tier) or the real H5P core JS (integration/contract tier).
 */

module.exports = {
  eventDispatcher: require('./event-dispatcher.contract'),
  presave: require('./presave.contract')
};

