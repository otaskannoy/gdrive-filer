import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';

const GAS_GLOBALS = {
  console: 'readonly',
  Drive: 'readonly',
  DriveApp: 'readonly',
  LockService: 'readonly',
  Logger: 'readonly',
  MailApp: 'readonly',
  PropertiesService: 'readonly',
  ScriptApp: 'readonly',
  SpreadsheetApp: 'readonly',
  UrlFetchApp: 'readonly',
  Utilities: 'readonly',
};

const MODULE_GLOBALS = {
  CONFIG: 'readonly',
  ConfigService: 'readonly',
  Formatter: 'readonly',
  DriveService: 'readonly',
  GeminiService: 'readonly',
  ExcelService: 'readonly',
  PdfService: 'readonly',
  BatchProcessor: 'readonly',
  NotificationService: 'readonly',
  ReportService: 'readonly',
  CompanyNormalizer: 'readonly',
};

export default [
  { ignores: ['src/vendor/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: {
        ...GAS_GLOBALS,
        ...MODULE_GLOBALS,
      },
    },
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ['src/Config.js'],
    languageOptions: {
      globals: {
        CONFIG: 'off',
        ConfigService: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^(CONFIG|ConfigService)$' }],
    },
  },
  {
    files: ['src/Formatter.js'],
    languageOptions: {
      globals: {
        Formatter: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^Formatter$' }],
    },
  },
  {
    files: ['src/DriveService.js'],
    languageOptions: {
      globals: {
        DriveService: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^DriveService$' }],
    },
  },
  {
    files: ['src/GeminiService.js'],
    languageOptions: {
      globals: {
        GeminiService: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^GeminiService$' }],
    },
  },
  {
    files: ['src/ExcelService.js'],
    languageOptions: {
      globals: {
        ExcelService: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^ExcelService$' }],
    },
  },
  {
    files: ['src/PdfService.js'],
    languageOptions: {
      globals: {
        PdfService: 'off',
        PDFLib: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^PdfService$' }],
    },
  },
  {
    files: ['src/BatchProcessor.js'],
    languageOptions: {
      globals: {
        BatchProcessor: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^BatchProcessor$' }],
    },
  },
  {
    files: ['src/NotificationService.js'],
    languageOptions: {
      globals: {
        NotificationService: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^NotificationService$' }],
    },
  },
  {
    files: ['src/ReportService.js'],
    languageOptions: {
      globals: {
        ReportService: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^ReportService$' }],
    },
  },
  {
    files: ['src/CompanyNormalizer.js'],
    languageOptions: {
      globals: {
        CompanyNormalizer: 'off',
      },
    },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^CompanyNormalizer$' }],
    },
  },
  {
    files: ['src/Main.js'],
    rules: {
      'no-unused-vars': [
        'error',
        {
          varsIgnorePattern:
            '^(runReceiptBatch|runDocumentBatch|runNotificationTask|runMonthlyReportTask|setupTriggers|clearTriggers|checkConfig)$',
        },
      ],
    },
  },
  eslintConfigPrettier,
];
