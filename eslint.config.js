import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', '.claude']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      // Explicit root prevents typescript-eslint from trying to infer it
      // from the config file's location — which breaks when multiple worktrees
      // are present (or have been present in this session).
      parserOptions: {
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Allow _-prefixed identifiers as intentionally unused (e.g. _options in converter
      // overload signatures, _id in destructuring-to-omit patterns).
      '@typescript-eslint/no-unused-vars': ['error', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        ignoreRestSiblings: true,
      }],
      // onSnapshot hooks reset loading state synchronously before subscribing — this is the
      // correct Firestore subscription pattern and does not cause cascading renders in practice
      // because the subscription callback immediately fires with the cached snapshot.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  // Vendored shadcn/ui files export both components and variant helpers from the same file;
  // this is the upstream shadcn convention and HMR warnings are irrelevant for these files.
  // AuthContext/ThemeContext co-locate the hook with its Provider — a standard React context pattern.
  {
    files: [
      'src/components/ui/**/*.{ts,tsx}',
      'src/features/auth/AuthContext.tsx',
      'src/features/theme/ThemeContext.tsx',
    ],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])
