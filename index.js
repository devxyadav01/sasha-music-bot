// Root bootstrapper for bot hosting panels whose default STARTUP_FILE is `index.js`
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

const entry = path.join(__dirname, 'dist', 'index.js');

if (!fs.existsSync(entry)) {
    console.log('◌ Building Sasha TypeScript output (dist/)...');
    if (!fs.existsSync(path.join(__dirname, 'node_modules'))) {
        console.log('◌ Installing dependencies...');
        execSync('npm install --no-audit --no-fund', { stdio: 'inherit', cwd: __dirname });
    }
    execSync('npm run build', { stdio: 'inherit', cwd: __dirname });
}

require(entry);
