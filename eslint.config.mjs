// Code-Prüfung (ESLint, „flat config“). Aufruf:  eslint js
// Alle Skripte teilen sich einen Namensraum: Jede Datei darf die Namen der anderen
// Dateien benutzen – Tippfehler in Namen fallen trotzdem auf (no-undef).
import fs from 'node:fs';
import path from 'node:path';

const browser = [
  ...JSON.parse(fs.readFileSync('tools/browser-globals.json', 'utf8')),
  // nur in sicheren Umgebungen (https/App) vorhanden, daher nicht in der Liste
  'ImageCapture', 'BarcodeDetector',
];
const files = fs.readdirSync('js').filter((f) => f.endsWith('.js'));
const DECL = /^(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)/gm;
const own = Object.fromEntries(files.map((f) => [f, [...fs.readFileSync(path.join('js', f), 'utf8').matchAll(DECL)].map((m) => m[1])]));

const rules = {
  // echte Fehler
  'no-undef': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-dupe-else-if': 'error',
  'no-unreachable': 'error',
  'no-self-assign': 'error',
  'no-self-compare': 'error',
  'no-cond-assign': ['error', 'except-parens'],
  'no-constant-condition': ['error', { checkLoops: false }],
  'no-constant-binary-expression': 'error',
  'no-fallthrough': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'no-unsafe-optional-chaining': 'error',
  'no-sparse-arrays': 'error',
  'no-loss-of-precision': 'error',
  'no-async-promise-executor': 'error',
  'no-global-assign': 'error',
  'no-func-assign': 'error',
  'no-const-assign': 'error',
  'no-import-assign': 'error',
  'no-setter-return': 'error',
  'getter-return': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-redeclare': 'error',
  'no-shadow-restricted-names': 'error',
  'no-unused-private-class-members': 'error',
  'no-shadow': ['error', { builtinGlobals: false, hoist: 'functions' }],
  // Aufräumen
  'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }],
  'no-useless-catch': 'error',
  'no-useless-escape': 'error',
  'no-extra-boolean-cast': 'error',
  'prefer-const': ['error', { destructuring: 'all' }],
  'no-var': 'error',
  eqeqeq: ['error', 'smart'],
};

export default files.map((f) => {
  const globals = Object.fromEntries(browser.map((n) => [n, 'readonly']));
  for (const [other, names] of Object.entries(own)) {
    if (other !== f) names.forEach((n) => { globals[n] = 'writable'; });
  }
  return {
    files: [`js/${f}`],
    languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    // core.js hält den gemeinsamen Zustand – andere Dateien weisen neu zu
    rules: f === 'core.js' ? { ...rules, 'prefer-const': 'off' } : rules,
  };
});
