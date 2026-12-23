import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

// `no-restricted-imports` no revisa `import()`, así que se prohíbe en las capas internas.
const sinImportDinamico = {
  selector: 'ImportExpression',
  message: 'Las capas internas solo usan importaciones estáticas, para que ESLint pueda revisarlas.',
};

export default defineConfig(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'build/'] },
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['jest.config.js'],
    languageOptions: { globals: { module: 'writable' } },
  },

  // Reglas de capas: se define lo permitido, y todo lo demás queda prohibido.
  {
    files: ['src/dominio/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: '^(?!\\./(?!\\.\\.))',
          message: 'El dominio solo puede importar archivos del dominio.',
        }],
      }],
      'no-restricted-syntax': ['error',
        sinImportDinamico,
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: 'El dominio no lee el reloj: recibe la fecha.',
        },
        {
          selector: "MemberExpression[object.name='Date'][property.name='now']",
          message: 'El dominio no lee el reloj: recibe la fecha.',
        },
      ],
    },
  },
  {
    files: ['src/aplicacion/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: '^(?!\\./(?!\\.\\.)|\\.\\./dominio/(?!\\.\\.)|node:crypto$)',
          message: 'La aplicación solo puede importar de aplicación, dominio y node:crypto.',
        }],
      }],
      'no-restricted-syntax': ['error', sinImportDinamico],
    },
  },
  {
    files: ['src/infraestructura/**/*.ts', 'src/lambdas/programador.ts', 'src/lambdas/notificador.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          regex: '^@nestjs/|/api/',
          message: 'NestJS solo se usa en la API, para que las otras Lambdas arranquen rápido.',
        }],
      }],
    },
  },
);
