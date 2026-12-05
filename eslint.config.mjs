// Code-Prüfung (ESLint, „flat config“). Aufruf:  eslint js
// Jede Datei ist ein ES-Modul: Namen aus anderen Dateien kommen nur per import herein,
// Tippfehler in Namen fallen auf (no-undef), unbenutzte Importe ebenso (no-unused-vars).
import fs from 'node:fs';

const browser = [
  ...JSON.parse(fs.readFileSync('tools/browser-globals.json', 'utf8')),
  // nur in sicheren Umgebungen (https/App) vorhanden, daher nicht in der Liste
  'ImageCapture', 'BarcodeDetector',
];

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
  'no-unused-vars': ['error', { vars: 'all', args: 'none', caughtErrors: 'none' }],
  'no-useless-catch': 'error',
  'no-useless-escape': 'error',
  'no-extra-boolean-cast': 'error',
  'prefer-const': ['error', { destructuring: 'all' }],
  'no-var': 'error',
  eqeqeq: ['error', 'smart'],
};

export default [{
  files: ['js/**/*.js'],
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    globals: Object.fromEntries(browser.map((n) => [n, 'readonly'])),
  },
  linterOptions: { reportUnusedDisableDirectives: 'error' },
  rules: {
    ...rules,
    // Übersicht: eine Funktion passt auf eine Bildschirmseite und hat überschaubar viele Verzweigungen
    complexity: ['error', 20],
    'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
  },
}, {
  // Einzeltests laufen in Node
  files: ['tests/unit/**/*.js'],
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
    globals: { globalThis: 'readonly', console: 'readonly' },
  },
  rules,
}];
