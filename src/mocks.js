'use strict';

/**
 * Generic H5P-core collaborator mocks — the reusable, type-agnostic stubs.
 *
 * These are the *mock* half of the parity/contract tier: the same modules the unit
 * tier imports and the contract suites (see ./contracts) validate against the real
 * H5P core JS. They are deliberately free of any test-runner dependency (no
 * Mocha/Chai/Sinon) so the harness stays runner-agnostic.
 *
 * Confirmed reused by every legacy content type touched so far: MultiChoice and
 * DragQuestion `presave.js` also call `checkNestedRequirements`, and all legacy
 * widgets construct an `H5P.EventDispatcher`.
 */

/**
 * Minimal `H5P.EventDispatcher` stand-in: `on` / `off` / `trigger` only.
 *
 * H5P-internal (importing the real one pulls the runtime), so we stub it. The trigger
 * hands listeners an event-shaped object exposing `.data` (matching the real
 * `H5P.Event.data`) plus a convenience `getData()`.
 *
 * DOM/jQuery: none.
 *
 * @returns {Function} an EventDispatcher constructor
 */
function makeEventDispatcher() {
  return function EventDispatcher() {
    const handlers = {};
    this.on = function (event, cb) {
      (handlers[event] = handlers[event] || []).push(cb);
    };
    this.off = function (event, cb) {
      if (!handlers[event]) {
        return;
      }
      handlers[event] = handlers[event].filter(function (h) {
        return h !== cb;
      });
    };
    this.trigger = function (event, data) {
      (handlers[event] || []).slice().forEach(function (cb) {
        cb({ data: data, getData: function () { return data; } });
      });
    };
  };
}

/**
 * Stub for `H5PEditor.Presave` used by every legacy `presave.js`.
 *
 * Mirrors the two members those scripts read: `checkNestedRequirements` and
 * `exceptions.InvalidContentSemanticsException`.
 *
 * Known, documented drift vs. the real `Presave` (validated by the contract tier):
 *  - the real `InvalidContentSemanticsException(name, message)` takes the *name* as its
 *    first argument and sets `.code = 'H5P-P500'`; this mock takes the *message* and
 *    hardcodes `.name = 'InvalidContentSemanticsException'`. The shared contract asserts
 *    only what both honor (a throwable with a string `.name`), so the drift is contained.
 *
 * DOM/jQuery: none.
 *
 * @returns {{checkNestedRequirements: Function, exceptions: object}}
 */
function makePresaveStub() {
  function InvalidContentSemanticsException(message) {
    this.name = 'InvalidContentSemanticsException';
    this.message = message;
  }
  InvalidContentSemanticsException.prototype = Object.create(Error.prototype);
  InvalidContentSemanticsException.prototype.constructor = InvalidContentSemanticsException;

  return {
    /**
     * checkNestedRequirements(content, 'content.question'):
     * the first path segment names the passed object; the rest are nested keys.
     */
    checkNestedRequirements: function (obj, requirement) {
      const parts = String(requirement).split('.');
      let current = obj;
      for (let i = 1; i < parts.length; i++) {
        if (current === undefined || current === null ||
            !Object.prototype.hasOwnProperty.call(current, parts[i])) {
          return false;
        }
        current = current[parts[i]];
      }
      return true;
    },
    exceptions: {
      InvalidContentSemanticsException: InvalidContentSemanticsException
    }
  };
}

module.exports = {
  makeEventDispatcher,
  makePresaveStub
};

