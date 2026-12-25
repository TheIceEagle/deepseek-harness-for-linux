// Read the environment that the user's terminal has. An app opened from the
// desktop starts without it, so tools added in ~/.bashrc or ~/.zshrc, such as
// a Node version manager, would be missing. Follows the official desktop app.
import { spawn } from 'node:child_process';
import { homedir, userInfo } from 'node:os';

const MARK = 'HARNESS_SHELL_ENVIRONMENT';
const PRINT = `printf '\\0%s\\0' ${MARK}; command env -0 || exit; printf '\\0%s\\0' ${MARK}; exit`;
// Keep oh-my-zsh's update question and tmux autostart from blocking the shell.
const QUIET = { DISABLE_AUTO_UPDATE: 'true', ZSH_TMUX_AUTOSTARTED: 'true', ZSH_TMUX_AUTOSTART: 'false' };
// These describe the shell that was started here, not the user's setup.
const SHELL_ONLY = new Set(['PWD', 'OLDPWD', 'SHLVL', '_', ...Object.keys(QUIET)]);

/** The user's variables, or nothing when no shell answers. */
export async function readShellEnvironment({ shells = defaultShells(), timeoutMs = 10000 } = {}) {
  for (const shell of shells) {
    const variables = await readShell(shell, timeoutMs);
    if (variables) return variables;
  }
  return {};
}

function defaultShells() {
  return [...new Set([userInfo().shell, '/bin/bash', '/bin/sh'].filter(Boolean))];
}

function readShell(shell, timeoutMs) {
  return new Promise(resolve => {
    // A login and interactive shell reads all startup files. Its own session
    // keeps it away from the terminal that the app may have been started from.
    const child = spawn(shell, ['-ilc', PRINT], {
      cwd: homedir(), env: { ...process.env, ...QUIET }, stdio: ['ignore', 'pipe', 'ignore'], detached: true,
    });
    const timer = setTimeout(() => {
      resolve();
      try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    }, timeoutMs);
    let output = '';
    child.stdout.setEncoding('utf8');
    // Programs that a startup file leaves running can keep the output open, so
    // stop at the second mark instead of waiting for the end.
    child.stdout.on('data', function read(chunk) {
      output += chunk;
      const parts = output.split(`\0${MARK}\0`);
      if (parts.length < 3) return;
      clearTimeout(timer);
      child.stdout.off('data', read).resume();
      resolve(parse(parts[1]));
    });
    child.on('error', () => resolve());
    child.on('close', () => { clearTimeout(timer); resolve(); });
    child.unref();
  });
}

function parse(text) {
  const variables = text.split('\0').filter(entry => entry.indexOf('=') > 0)
    .map(entry => [entry.slice(0, entry.indexOf('=')), entry.slice(entry.indexOf('=') + 1)]);
  // The app decides where Harness keeps its data, so DSH_ names stay as they are.
  return Object.fromEntries(variables.filter(([name]) => !SHELL_ONLY.has(name) && !name.startsWith('DSH_')));
}
