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
 * Mirrors the members those scripts read: `checkNestedRequirements`, `validateScore`,
 * and `exceptions.{InvalidContentSemanticsException, InvalidMaxScoreException}`.
 *
 * `validateScore` was added because `H5P.MultiChoice`'s `presave.js` calls
 * `presave.validateScore(score)` (unlike TrueFalse, which never did) — grown here per
 * docs/03-contracts-and-parity.md rather than stubbed locally in a content type.
 *
 * Known, documented drift vs. the real `Presave` (validated by the contract tier):
 *  - the real `InvalidContentSemanticsException(name, message)` takes the *name* as its
 *    first argument and sets `.code = 'H5P-P500'`; this mock takes the *message* and
 *    hardcodes `.name = 'InvalidContentSemanticsException'`. The shared contract asserts
 *    only what both honor (a throwable with a string `.name`), so the drift is contained.
 *  - same shape of drift for `InvalidMaxScoreException`: the real one sets
 *    `.code = 'H5P-P400'`; the mock only hardcodes `.name`.
 *
 * DOM/jQuery: none.
 *
 * @returns {{checkNestedRequirements: Function, validateScore: Function, exceptions: object}}
 */
function makePresaveStub() {
  function InvalidContentSemanticsException(message) {
    this.name = 'InvalidContentSemanticsException';
    this.message = message;
  }
  InvalidContentSemanticsException.prototype = Object.create(Error.prototype);
  InvalidContentSemanticsException.prototype.constructor = InvalidContentSemanticsException;

  function InvalidMaxScoreException(message) {
    this.name = 'InvalidMaxScoreException';
    this.message = message;
  }
  InvalidMaxScoreException.prototype = Object.create(Error.prototype);
  InvalidMaxScoreException.prototype.constructor = InvalidMaxScoreException;

  function isInt(value) {
    return !isNaN(value) && (function (x) {
      return (x | 0) === x;
    })(parseFloat(value));
  }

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
    /**
     * validateScore(score): true for a non-negative integer score, else throws
     * `exceptions.InvalidMaxScoreException`. Mirrors the real static `Presave.validateScore`.
     */
    validateScore: function (score) {
      if (!isInt(score) || score < 0) {
        throw new this.exceptions.InvalidMaxScoreException();
      }
      return true;
    },
    exceptions: {
      InvalidContentSemanticsException: InvalidContentSemanticsException,
      InvalidMaxScoreException: InvalidMaxScoreException
    }
  };
}

module.exports = {
  makeEventDispatcher,
  makePresaveStub
};

