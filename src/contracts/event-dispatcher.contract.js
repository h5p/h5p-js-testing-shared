'use strict';

/**
 * Shared, implementation-agnostic CONTRACT for an H5P `EventDispatcher`.
 *
 * Authored once, asserted against "an implementation of X" — runnable against either
 * the mock (`makeEventDispatcher()`, unit tier) or the real
 * `h5p-js-library` EventDispatcher (integration/contract tier). If both satisfy this
 * suite, the mock is a faithful stand-in; drift surfaces as a failure here.
 *
 * Runner-agnostic: the test framework is injected as `ctx` ({ describe, it, expect })
 * so this file carries no Mocha/Chai dependency.
 *
 * Scope discipline — only behaviors BOTH the mock and the real implementation honor:
 *  - `on(type, cb)` registers a listener; `trigger(type, data)` invokes it with an
 *    event whose `.data` equals the payload.
 *  - `off(type, cb)` removes a specific listener.
 *  - multiple listeners for one type all fire.
 * Real-only extras (wildcard `*`, `once`, `newListener`, TypeError on bad listener)
 * are intentionally NOT part of the shared contract — they are validated in the core
 * repo's own unit tests, not asserted against the mock.
 *
 * @param {() => object} createDispatcher factory returning a fresh dispatcher instance
 * @param {{describe: Function, it: Function, expect: Function}} ctx test-runner globals
 */
module.exports = function eventDispatcherContract(createDispatcher, ctx) {
  const { describe, it, expect } = ctx;

  describe('EventDispatcher contract', function () {
    it('invokes an on() listener when trigger() fires, with the event data', function () {
      const ed = createDispatcher();
      let received;
      ed.on('ping', function (event) { received = event.data; });
      ed.trigger('ping', { n: 1 });
      expect(received).to.deep.equal({ n: 1 });
    });

    it('off() removes a specific listener', function () {
      const ed = createDispatcher();
      let count = 0;
      const cb = function () { count++; };
      ed.on('e', cb);
      ed.trigger('e');
      ed.off('e', cb);
      ed.trigger('e');
      expect(count).to.equal(1);
    });

    it('fires every listener registered for the same type', function () {
      const ed = createDispatcher();
      let a = 0;
      let b = 0;
      ed.on('e', function () { a++; });
      ed.on('e', function () { b++; });
      ed.trigger('e');
      expect(a).to.equal(1);
      expect(b).to.equal(1);
    });
  });
};

