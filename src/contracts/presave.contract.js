'use strict';

/**
 * Shared, implementation-agnostic CONTRACT for the editor `Presave` surface used by
 * every legacy `presave.js`.
 *
 * Authored once, asserted against "an implementation of X" — runnable against either
 * the mock (`makePresaveStub()`, unit tier) or the real `h5p-editor-php-library`
 * `Presave` (integration/contract tier). Both expose `checkNestedRequirements` and
 * `exceptions.InvalidContentSemanticsException` (as members on the object / statics on
 * the class), so the contract reads them uniformly.
 *
 * Runner-agnostic: the test framework is injected as `ctx` ({ describe, it, expect }).
 *
 * Scope discipline — only the surface BOTH honor:
 *  - `checkNestedRequirements(content, 'content.question')`: first segment names the
 *    object, remaining segments are nested keys; true when present, false when a key is
 *    missing or the content is undefined.
 *  - `exceptions.InvalidContentSemanticsException` is a constructor whose instances are
 *    throwable and carry a string `.name`.
 * Deliberately NOT asserted: the exact `.name` string and `.code` — the mock hardcodes
 * `.name = 'InvalidContentSemanticsException'`; the real one derives `.name` from its
 * first argument and sets `.code = 'H5P-P500'`. That drift is documented and the
 * mocked surface is kept minimal on purpose.
 *
 * @param {() => object} getPresave factory returning the Presave surface
 *        (mock object, or the real `Presave` class with statics)
 * @param {{describe: Function, it: Function, expect: Function}} ctx test-runner globals
 */
module.exports = function presaveContract(getPresave, ctx) {
  const { describe, it, expect } = ctx;

  describe('Presave contract', function () {
    describe('checkNestedRequirements', function () {
      it('is true when the nested key exists (first segment names the object)', function () {
        const P = getPresave();
        expect(P.checkNestedRequirements({ question: 'x' }, 'content.question')).to.equal(true);
      });

      it('is false when the nested key is missing', function () {
        const P = getPresave();
        expect(P.checkNestedRequirements({}, 'content.question')).to.equal(false);
      });

      it('is false for undefined content', function () {
        const P = getPresave();
        expect(P.checkNestedRequirements(undefined, 'content.question')).to.equal(false);
      });
    });

    describe('exceptions.InvalidContentSemanticsException', function () {
      it('is a constructor', function () {
        const P = getPresave();
        expect(P.exceptions.InvalidContentSemanticsException).to.be.a('function');
      });

      it('produces a throwable instance with a string name', function () {
        const P = getPresave();
        const Ex = P.exceptions.InvalidContentSemanticsException;
        let thrown;
        try {
          throw new Ex('question is required');
        }
        catch (err) {
          thrown = err;
        }
        expect(thrown).to.be.an('object');
        expect(thrown.name).to.be.a('string');
      });
    });
  });
};

