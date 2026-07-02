'use strict';

/**
 * Structural core of the H5P Tier-2 (legacy global-IIFE) test harness.
 *
 * Responsibilities (all generic; nothing content-type specific lives here):
 *  1. Register a real DOM (jsdom) on `global` via global-jsdom — lazily, once.
 *  2. Wire the *real* jQuery onto `H5P.jQuery` (public MIT package, runs on jsdom).
 *  3. Build a resettable fake `H5P` / `H5PEditor` / `H5PUpgrades` / `H5PPresave`
 *     namespace so legacy scripts can be evaluated in Node.
 *  4. Provide `loadScript(relPath)` — the load-globals-first → eval → read-off-global
 *     sequence these concatenated scripts require.
 *
 * Per-type collaborator stubs (e.g. `H5P.TrueFalse.Answer`) intentionally DO NOT live
 * here — each library layers those on top in its own `tests/setup/`.
 *
 * Runner-agnostic: no Mocha/Chai/Sinon. jsdom + jQuery are required lazily so simply
 * importing this module (e.g. for the mocks or contracts) never forces a DOM.
 *
 * Because the shared harness cannot know the consuming library's root, it is a
 * factory: `createHarness(libRoot)` binds `loadScript`/paths to that root.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const { makeEventDispatcher, makePresaveStub } = require('./mocks');

let domRegistered = false;

/**
 * Register a real DOM (jsdom) on `global` exactly once. Idempotent and lazy so that
 * importing the harness for non-DOM uses (mocks/contracts) never pulls jsdom.
 */
function registerDom() {
  if (domRegistered) {
    return;
  }
  // eslint-disable-next-line global-require
  require('global-jsdom/register');
  domRegistered = true;
}

/**
 * The generic `H5P.createTitle` stand-in (identity — legacy widgets only need it to
 * exist and echo the title back).
 */
function createTitle(title) {
  return title;
}

/**
 * Create a harness bound to a specific library root.
 *
 * @param {string} libRoot absolute path to the consuming library (the base for
 *                         `loadScript` relative paths, e.g. `scripts/foo.js`).
 * @returns {{jQuery: Function, LIB_ROOT: string, resetGlobals: Function, loadScript: Function, createTitle: Function}}
 */
function createHarness(libRoot) {
  registerDom();
  // eslint-disable-next-line global-require
  const jQuery = require('jquery');
  const LIB_ROOT = libRoot;

  /**
   * (Re)build the fake namespace on `global`. Call from a spec's beforeEach to
   * guarantee no state leaks between tests.
   *
   * @returns {object} the fresh global.H5P
   */
  function resetGlobals() {
    const H5P = {
      jQuery: jQuery,
      EventDispatcher: makeEventDispatcher(),
      createTitle: createTitle
    };

    global.H5P = H5P;
    global.H5PUpgrades = {};
    global.H5PPresave = {};
    global.H5PEditor = { Presave: makePresaveStub() };

    return H5P;
  }

  /**
   * Evaluate a legacy script against the current globals. The script mutates the
   * global namespace (e.g. sets H5P.TrueFalse.AnswerGroup, H5PUpgrades[...]);
   * callers read the result off `global.*` afterwards.
   *
   * @param {string} relPath path relative to `libRoot`
   */
  function loadScript(relPath) {
    const abs = path.resolve(LIB_ROOT, relPath);
    const code = fs.readFileSync(abs, 'utf8');
    vm.runInThisContext(code, { filename: abs });
  }

  return { jQuery, LIB_ROOT, resetGlobals, loadScript, createTitle };
}

module.exports = {
  createHarness,
  createTitle,
  registerDom
};

