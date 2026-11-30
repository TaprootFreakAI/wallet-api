const fs = require('fs');
const path = require('path');

// Coverage gate: every TypeScript file under src must reach 100 % lines, branches, functions, and statements.
// A file that is below 100 % must be listed in coverage-exemptions.txt with a reason. The list only shrinks.
const SRC_DIR = path.join(__dirname, 'src');
const EXEMPTIONS_FILE = path.join(__dirname, 'coverage-exemptions.txt');
const FULL = { lines: 100, branches: 100, functions: 100, statements: 100 };

function listSourceFiles(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return listSourceFiles(full);
      return entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [full] : [];
    })
    .sort();
}

function toRepoPath(file) {
  return path.relative(__dirname, file).split(path.sep).join('/');
}

function readExemptions(sourceFiles) {
  const known = new Set(sourceFiles.map(toRepoPath));
  const exemptions = new Map();
  const errors = [];

  fs.readFileSync(EXEMPTIONS_FILE, 'utf8')
    .split(/\r?\n/)
    .forEach((raw, index) => {
      const line = raw.trim();
      if (!line || line.startsWith('#')) return;

      const match = /^(\S+)\s+(.*\S)$/.exec(line);
      const where = `coverage-exemptions.txt:${index + 1}`;
      if (!match) {
        errors.push(`${where}: expected "<path> <reason>", got "${line}"`);
        return;
      }

      const [, file, reason] = match;
      if (!known.has(file)) errors.push(`${where}: ${file} is not a source file under src`);
      else if (exemptions.has(file)) errors.push(`${where}: ${file} is listed twice`);
      else exemptions.set(file, reason);
    });

  if (errors.length) throw new Error(`Invalid coverage exemption list:\n${errors.join('\n')}`);
  return exemptions;
}

function buildCoverageThreshold() {
  const sourceFiles = listSourceFiles(SRC_DIR);
  const exemptions = readExemptions(sourceFiles);

  // One threshold entry per gated file, keyed by absolute path, so Jest checks each file on its own.
  // Exempt files get no entry and are still collected and reported.
  return Object.fromEntries(
    sourceFiles.filter((file) => !exemptions.has(toRepoPath(file))).map((file) => [file, FULL]),
  );
}

module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  testMatch: ['**/*.spec.ts'],
  moduleFileExtensions: ['ts', 'js', 'json'],
  clearMocks: true,
  collectCoverageFrom: ['<rootDir>/src/**/*.ts', '!<rootDir>/src/**/*.d.ts'],
  coverageDirectory: '<rootDir>/coverage',
  coverageReporters: ['text-summary', 'text', 'lcov'],
  coverageThreshold: buildCoverageThreshold(),
};
