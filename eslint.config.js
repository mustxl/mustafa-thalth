import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'dev-dist/**/*', 'public/assets/aistudio/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
