const RESET = '\x1b[0m';
const DIM = '\x1b[2m';
const LAVENDER = '\x1b[38;2;201;167;235m';
const MIST = '\x1b[38;2;149;197;240m';
const SAGE = '\x1b[38;2;166;217;184m';
const CHAMPAGNE = '\x1b[38;2;232;200;155m';
const ROSE = '\x1b[38;2;217;155;155m';

function ts(): string {
    const d = new Date();
    return d.toISOString().replace('T', ' ').slice(0, 19);
}

export const logger = {
    banner(): void {
        console.log('');
        console.log(`${LAVENDER}  ┌──────────────────────────────────────────┐${RESET}`);
        console.log(`${LAVENDER}  │${RESET}   ✦  Sasha  ·  high-precision audio      ${LAVENDER}│${RESET}`);
        console.log(`${LAVENDER}  └──────────────────────────────────────────┘${RESET}`);
        console.log('');
    },
    info(scope: string, message: string): void {
        console.log(`${DIM}${ts()}${RESET} ${MIST}◇ ${scope.padEnd(11)}${RESET} ${message}`);
    },
    ok(scope: string, message: string): void {
        console.log(`${DIM}${ts()}${RESET} ${SAGE}✓ ${scope.padEnd(11)}${RESET} ${message}`);
    },
    warn(scope: string, message: string): void {
        console.log(`${DIM}${ts()}${RESET} ${CHAMPAGNE}△ ${scope.padEnd(11)}${RESET} ${message}`);
    },
    error(scope: string, message: string, err?: unknown): void {
        console.error(`${DIM}${ts()}${RESET} ${ROSE}× ${scope.padEnd(11)}${RESET} ${message}`);
        if (err) {
            console.error(err instanceof Error ? `${DIM}${err.stack ?? err.message}${RESET}` : err);
        }
    },
};
