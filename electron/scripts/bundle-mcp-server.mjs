#!/usr/bin/env node
/**
 * Bundle MCP Server with all its dependencies for Electron packaging
 * This script creates a standalone mcp-server directory with all required node_modules
 * Works on Windows, macOS, and Linux
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const nodeDir = path.join(rootDir, 'node');
const electronDir = path.join(rootDir, 'electron');
const bundleDir = path.join(electronDir, 'mcp-server-bundle');

console.log('Bundling MCP Server...');
console.log(`Root dir: ${rootDir}`);
console.log(`Node dir: ${nodeDir}`);
console.log(`Bundle dir: ${bundleDir}`);

// Clean up existing bundle
if (fs.existsSync(bundleDir)) {
  console.log('Removing existing bundle...');
  fs.rmSync(bundleDir, { recursive: true });
}
fs.mkdirSync(bundleDir, { recursive: true });

// Copy dist files
const distDir = path.join(nodeDir, 'dist');
console.log(`Copying dist files from ${distDir}...`);
copyDir(distDir, bundleDir);

// Copy package.json
const packageJson = JSON.parse(fs.readFileSync(path.join(nodeDir, 'package.json'), 'utf-8'));
// Only keep production dependencies
const prodPackageJson = {
  name: packageJson.name,
  version: packageJson.version,
  type: packageJson.type,
  dependencies: packageJson.dependencies,
  // Keep optional deps (e.g. better-sqlite3) so the bundled server can enable
  // additional database types when available.
  optionalDependencies: packageJson.optionalDependencies,
};
fs.writeFileSync(path.join(bundleDir, 'package.json'), JSON.stringify(prodPackageJson, null, 2));
console.log('Created package.json');

// Install production dependencies
console.log('Installing production dependencies...');
try {
  // Prefer copying from the workspace install to avoid slow/flaky network
  // during packaging. Falls back to `npm install` if anything looks off.
  copyProductionNodeModules(rootDir, nodeDir, bundleDir, packageJson.name);
} catch (error) {
  console.warn(
    'Failed to copy dependencies from workspace install, falling back to npm install:',
    error.message,
  );
  try {
    // Do not use `--ignore-scripts`: native optional deps (like better-sqlite3)
    // require install scripts to download/build binaries.
    execSync('npm install --omit=dev --no-audit --no-fund', {
      cwd: bundleDir,
      stdio: 'inherit',
    });
  } catch (installError) {
    console.error('Failed to install dependencies:', installError.message);
    process.exit(1);
  }
}

// ── Trim bloat from bundled node_modules ──────────────────────────────────
trimBundledDeps(bundleDir);

// List contents
console.log('\nMCP Server bundled successfully!');
console.log('Contents:');
const files = fs.readdirSync(bundleDir);
for (const file of files) {
  const stat = fs.statSync(path.join(bundleDir, file));
  console.log(`  ${stat.isDirectory() ? '[DIR]' : '[FILE]'} ${file}`);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    console.error(`Source directory does not exist: ${src}`);
    process.exit(1);
  }

  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function copyProductionNodeModules(rootDir, nodeDir, bundleDir, selfPackageName) {
  let out = '';
  try {
    out = execSync('npm ls --omit=dev --parseable --all', {
      cwd: nodeDir,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    // `npm ls` exits non-zero when optional deps are missing. That is fine for
    // bundling as long as required deps are present; we can still use stdout.
    const e = err;
    const stdout = e?.stdout ? String(e.stdout) : '';
    const stderr = e?.stderr ? String(e.stderr) : '';

    if (/\bnpm error missing:\b/i.test(stderr)) {
      throw err;
    }

    out = stdout;
    if (!out.trim()) {
      throw err;
    }
    console.warn(
      'npm ls reported issues (likely unmet optional deps); continuing with best-effort copy.',
    );
  }

  const rootNodeModules = path.join(rootDir, 'node_modules');
  const nodeNodeModules = path.join(nodeDir, 'node_modules');
  const selfLinkPath = path.join(rootNodeModules, selfPackageName);
  const packagePaths = new Set(
    out
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      // Include both hoisted deps and any nested deps under the workspace package.
      .filter(
        (p) => p.startsWith(rootNodeModules + path.sep) || p.startsWith(nodeNodeModules + path.sep),
      )
      // Exclude workspace self-link, which is usually a symlink back into the repo.
      .filter((p) => p !== selfLinkPath),
  );

  if (packagePaths.size === 0) {
    throw new Error('No production dependencies found from workspace install');
  }

  const destRoot = path.join(bundleDir, 'node_modules');
  fs.mkdirSync(destRoot, { recursive: true });

  console.log(`Copying ${packagePaths.size} production packages from workspace...`);
  for (const srcPath of packagePaths) {
    // Map any package under either <root>/node_modules or <root>/node/node_modules
    // into <bundle>/node_modules for correct resolution at runtime.
    const rel = srcPath.startsWith(rootNodeModules + path.sep)
      ? path.relative(rootNodeModules, srcPath)
      : path.relative(nodeNodeModules, srcPath);
    const destPath = path.join(destRoot, rel);
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.cpSync(srcPath, destPath, { recursive: true, dereference: true });
  }
}

function trimBundledDeps(bundleDir) {
  const nm = path.join(bundleDir, 'node_modules');
  if (!fs.existsSync(nm)) return;

  let saved = 0;

  function rmrf(p) {
    if (!fs.existsSync(p)) return;
    const stat = fs.statSync(p);
    saved += stat.isDirectory() ? dirSize(p) : stat.size;
    fs.rmSync(p, { recursive: true, force: true });
  }

  function dirSize(dir) {
    let total = 0;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, entry.name);
      total += entry.isDirectory() ? dirSize(fp) : fs.statSync(fp).size;
    }
    return total;
  }

  // ── node-sql-parser: keep only index.js + lib/ + ast/ ──────────────────
  const sqlParser = path.join(nm, 'node-sql-parser');
  if (fs.existsSync(sqlParser)) {
    rmrf(path.join(sqlParser, 'umd'));
    rmrf(path.join(sqlParser, 'build'));
    for (const f of fs.readdirSync(sqlParser)) {
      if (f.endsWith('.map')) rmrf(path.join(sqlParser, f));
    }
  }

  // ── sql.js: keep only sql-wasm.js + sql-wasm.wasm ─────────────────────
  const sqlJsDist = path.join(nm, 'sql.js', 'dist');
  if (fs.existsSync(sqlJsDist)) {
    const keep = new Set(['sql-wasm.js', 'sql-wasm.wasm']);
    for (const f of fs.readdirSync(sqlJsDist)) {
      if (!keep.has(f)) rmrf(path.join(sqlJsDist, f));
    }
  }

  // ── Global cleanup across all packages ─────────────────────────────────
  const junkPatterns = [
    'README.md',
    'readme.md',
    'CHANGELOG.md',
    'HISTORY.md',
    'LICENSE',
    'LICENSE.md',
    'license',
    'LICENCE',
    '.npmignore',
    '.eslintrc',
    '.eslintrc.json',
    '.prettierrc',
    '.editorconfig',
    '.travis.yml',
    '.github',
    'tsconfig.json',
    'tsconfig.build.json',
    'tslint.json',
    'Makefile',
    'Gruntfile.js',
    'Gulpfile.js',
    'example',
    'examples',
    'test',
    'tests',
    '__tests__',
    'spec',
    'specs',
    'doc',
    'docs',
    'coverage',
  ];

  function cleanPackage(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, entry.name);
      if (entry.isDirectory() && entry.name.startsWith('@')) {
        for (const sub of fs.readdirSync(fp, { withFileTypes: true })) {
          if (sub.isDirectory()) cleanSinglePackage(path.join(fp, sub.name));
        }
      } else if (entry.isDirectory()) {
        cleanSinglePackage(fp);
      }
    }
  }

  function cleanSinglePackage(pkgDir) {
    for (const name of junkPatterns) {
      rmrf(path.join(pkgDir, name));
    }
    for (const f of fs.readdirSync(pkgDir)) {
      if (f.endsWith('.map') || f.endsWith('.d.ts') || f.endsWith('.d.mts')) {
        rmrf(path.join(pkgDir, f));
      }
    }
  }

  cleanPackage(nm);

  const mb = (saved / 1024 / 1024).toFixed(1);
  console.log(`Trimmed ${mb} MB of unnecessary files from mcp-server bundle.`);
}
