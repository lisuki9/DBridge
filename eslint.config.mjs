import js from '@eslint/js';
import globals from 'globals';
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: [
      '**/.git/**',
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-electron/**',
      '**/release/**',
      '**/out/**',
      '**/build/**',
      '**/electron/mcp-server-bundle/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      react: reactPlugin,
      'react-hooks': reactHooksPlugin,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      'no-console': 'off',
      'no-debugger': 'warn',
      // TypeScript provides this check (and the JS version mis-fires on TS-only globals).
      'no-undef': 'off',
      // We intentionally use control-char ranges in a few validation regexes.
      'no-control-regex': 'off',

      // Prefer TypeScript-aware unused-vars rule.
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],

      // Too noisy for this codebase right now; prefer incremental tightening.
      '@typescript-eslint/no-explicit-any': 'off',

      // React 17+ JSX transform
      'react/react-in-jsx-scope': 'off',
      'react/jsx-uses-react': 'off',

      ...reactHooksPlugin.configs.recommended.rules,
      // Legit patterns like "load from localStorage then setState" shouldn't hard-fail lint.
      'react-hooks/set-state-in-effect': 'off',
      // We rely on exhaustive-deps to catch real issues; this is too noisy and flags safe patterns.
      'react-hooks/immutability': 'off',
    },
  },
  {
    files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
];
