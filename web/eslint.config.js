// Strict ESLint: typescript-eslint "strict" and "stylistic" presets with type checking, recommended
// Svelte rules, SonarJS (duplication, cognitive complexity), size limits that keep code split into
// small readable pieces, plus a few consistency rules. Formatting is left to Prettier.
import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import tailwind from 'eslint-plugin-better-tailwindcss'
import sonarjs from 'eslint-plugin-sonarjs'
import svelte from 'eslint-plugin-svelte'
import globals from 'globals'
import { defineConfig } from 'eslint/config'
import ts from 'typescript-eslint'
import svelteConfig from './svelte.config.js'

export default defineConfig(
  { ignores: ['dist', 'coverage', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  ts.configs.strictTypeChecked,
  ts.configs.stylisticTypeChecked,
  svelte.configs.recommended,
  sonarjs.configs.recommended,
  prettier,
  svelte.configs.prettier,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: {
        projectService: true,
        extraFileExtensions: ['.svelte'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: ts.parser, svelteConfig } },
    // {@render snippet()} reads as a call whose result is used: snippets return nothing on purpose.
    rules: { 'sonarjs/no-use-of-empty-return-value': 'off' },
  },
  {
    rules: {
      eqeqeq: 'error',
      'no-console': 'error',
      'no-param-reassign': 'error',
      'no-implicit-coercion': 'error',
      'object-shorthand': 'error',
      'prefer-template': 'error',
      'no-else-return': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-shadow': 'error',
      'svelte/block-lang': ['error', { script: 'ts' }],
      'svelte/button-has-type': 'error',
      'svelte/require-each-key': 'error',
      'svelte/no-target-blank': 'error',
      'svelte/no-useless-mustaches': 'error',
      'svelte/prefer-class-directive': 'error',
      'svelte/prefer-style-directive': 'error',
      'svelte/shorthand-attribute': 'error',
      'svelte/shorthand-directive': 'error',
      'svelte/spaced-html-comment': 'error',
    },
  },
  {
    // Size and shape: a function does one thing, a file one subject.
    rules: {
      'max-depth': ['error', 3],
      'max-params': ['error', 4],
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'no-nested-ternary': 'error',
      // Names say what they hold: no single letter but the domain's own (x, y: world pixel; c: colour index; i: loop
      // index), no abbreviation. cx, cy (chunk), sx, sy (screen), dx, dy (step) and ctx (canvas or Go context) stay.
      'id-length': ['error', { min: 2, exceptions: ['x', 'y', 'c', 'i', '_'], properties: 'never' }],
      'id-denylist': [
        'error',
        ...['cfg', 'conf', 'img', 'pal', 'ed', 'sel', 'msg', 'el', 'res', 'req', 'vp', 'tl', 'br', 'off', 'pct'],
        ...['dpr', 'tok', 'btn', 'tmp', 'val', 'idx', 'cnt', 'cur', 'buf', 'num', 'opts', 'fmt', 'rtf', 'mctx'],
      ],
      'sonarjs/cognitive-complexity': ['error', 15], // Sonar's default; a switch counts once
      'sonarjs/function-return-type': 'off', // union return types are checked by TypeScript
    },
  },
  {
    // Tailwind classes canonical and without conflicts (as Tailwind IntelliSense's suggestCanonicalClasses
    // and cssConflict).
    plugins: { 'better-tailwindcss': tailwind },
    // rootFontSize: lets px values canonicalise (p-[16px] → p-4), as IntelliSense does.
    settings: { 'better-tailwindcss': { entryPoint: 'src/app.css', rootFontSize: 16 } },
    rules: {
      'better-tailwindcss/enforce-canonical-classes': 'error',
      'better-tailwindcss/no-conflicting-classes': 'error',
    },
  },
  {
    // Tests: non-null assertions skip checks that add nothing, and Svelte component exports are
    // typed `any` when seen from a .ts file.
    // Size limits would only split describe blocks; exact values and random coordinates are what tests want.
    files: ['**/*.test.ts', 'e2e/**', 'src/test/**'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      'max-params': 'off',
      'sonarjs/no-floating-point-equality': 'off',
      'sonarjs/pseudo-random': 'off',
      'sonarjs/no-extra-arguments': 'off', // vi.fn() stand-ins are typed without parameters
    },
  },
  {
    // The root component: every panel's props and callbacks meet here (markup and styles count too). Its logic lives
    // in lib/ and templateTool.svelte.ts; keep it under this ceiling rather than adding wiring layers.
    files: ['src/App.svelte'],
    rules: { 'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }] },
  },
  {
    // shadcn-svelte components: copied by its CLI, kept close to upstream.
    files: ['src/components/ui/**'],
    rules: { 'sonarjs/no-redundant-optional': 'off' },
  },
)
