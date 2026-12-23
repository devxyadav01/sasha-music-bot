// Root bootstrapper for bot hosting panels whose default STARTUP_FILE is `index.js`.
// Automatically rebuilds `dist/` whenever missing OR whenever any file in `src/` is newer than `dist/index.js`.
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const entry = path.join(__dirname, 'dist', 'index.js');
const srcDir = path.join(__dirname, 'src');

function newestMtime(dir) {
    let latest = 0;
    if (!fs.existsSync(dir)) return latest;
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) {
            latest = Math.max(latest, newestMtime(full));
        } else {
            latest = Math.max(latest, fs.statSync(full).mtimeMs);
        }
    }
    return latest;
}

function needsBuild() {
    if (!fs.existsSync(entry)) return true;
    const distMtime = fs.statSync(entry).mtimeMs;
    const srcMtime = newestMtime(srcDir);
    return srcMtime > distMtime;
}

if (!fs.existsSync(path.join(__dirname, 'node_modules'))) {
    console.log('[Sasha] Installing dependencies...');
    execSync('npm install --no-audit --no-fund', { stdio: 'inherit', cwd: __dirname });
}

if (needsBuild()) {
    console.log('[Sasha] Source update detected — building dist/...');
    execSync('npm run build', { stdio: 'inherit', cwd: __dirname });
}

const pkg = require(path.join(__dirname, 'package.json'));
console.log(`[Sasha] Starting build v${pkg.version}...`);
require(entry);
