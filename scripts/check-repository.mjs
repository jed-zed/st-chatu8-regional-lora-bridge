import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectRepositoryEntry } from '../src/repository-policy.js';

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const ignoredDirectories = new Set([
  '.git',
  'node_modules',
  'coverage',
  'dist',
  'tmp',
  'local',
  'testbed',
]);

async function listFiles(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) continue;
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(absolute, relative)));
    } else if (entry.isFile()) {
      files.push({ relative, absolute });
    }
  }
  return files;
}

const issues = [];
for (const file of await listFiles(repositoryRoot)) {
  const extensionIssues = inspectRepositoryEntry(file.relative, '');
  if (extensionIssues.length > 0) {
    issues.push(...extensionIssues);
    continue;
  }
  const content = await readFile(file.absolute, 'utf8');
  issues.push(...inspectRepositoryEntry(file.relative, content));
}

if (issues.length > 0) {
  for (const issue of issues) {
    process.stderr.write(`${issue.code}: ${issue.file}\n`);
  }
  process.exitCode = 1;
} else {
  process.stdout.write('Repository policy scan passed.\n');
}
