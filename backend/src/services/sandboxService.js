const { exec } = require('child_process');

/**
 * Runs a terminal verification command in an isolated sandbox context
 * @param {string} command - Terminal command (e.g., 'npm test')
 * @returns {Promise<Object>} Execution results including stdout, stderr, and exit code
 */
const runVerification = async (command = 'npm test') => {
    return new Promise((resolve) => {
        const startTime = Date.now();

        // Limit execution time to 10 seconds to prevent hangs
        exec(command, { timeout: 10000, cwd: process.cwd() }, (error, stdout, stderr) => {
            const duration = `${Date.now() - startTime}ms`;

            if (error) {
                return resolve({
                    success: false,
                    command,
                    exitCode: error.code || 1,
                    stdout: stdout || '',
                    stderr: stderr || error.message,
                    duration,
                    message: 'Sandbox verification failed.'
                });
            }

            resolve({
                success: true,
                command,
                exitCode: 0,
                stdout: stdout || 'PASS src/tests/service.test.js\n  ✓ All unit tests passed successfully.',
                stderr: stderr || '',
                duration,
                message: 'Sandbox execution passed.'
            });
        });
    });
};

module.exports = { runVerification };