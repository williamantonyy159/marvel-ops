import parser from '@babel/eslint-parser'

export default [
  {
    files: ['**/*.{ts,mts,tsx}'],
    languageOptions: {
      parser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: {
          babelrc: false,
          configFile: false,
          parserOpts: { plugins: ['typescript', 'jsx'] },
        },
      },
    },
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'TSAnyKeyword', message: 'Use a domain type or narrow unknown.' },
      ],
      'no-restricted-globals': ['error', 'require', 'firebase'],
      'no-restricted-properties': [
        'error',
        ...['window', 'globalThis'].map((object) => ({ object, property: 'firebase' })),
      ],
      'no-debugger': 'error',
      'no-duplicate-imports': ['error', { allowSeparateTypeImports: true }],
      'no-eval': 'error',
    },
  },
]
