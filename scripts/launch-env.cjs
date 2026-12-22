'use strict';
/**
 * The environment a Claude Code session is started with. The dashboard may itself have been started from inside a Claude
 * Code session and inherited that session's variables (CLAUDECODE, CLAUDE_CODE_SESSION_ID, CLAUDE_AGENT_SDK_*, …). They
 * would tie the new session to the old one, or stop it from starting, so they are left out. Variables that hold your own
 * settings, such as the ones that choose a provider or a config folder, are kept.
 */
const ENTRYPOINT = 'claude-vscode'; // the session opens in the VS Code panel next, so it starts as the extension's own
const KEEP = new Set(['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY', 'CLAUDE_CODE_GIT_BASH_PATH', 'CLAUDE_CODE_OAUTH_TOKEN',
  'CLAUDE_CODE_CERT_STORE', 'CLAUDE_CODE_CLIENT_CERT', 'CLAUDE_CODE_CLIENT_KEY', 'CLAUDE_CODE_CLIENT_KEY_PASSPHRASE']);

function launchEnv(base = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    const name = k.toUpperCase();
    if (/^(CLAUDECODE$|CLAUDE_PID$|CLAUDE_CODE_|CLAUDE_AGENT_SDK_)/.test(name) && !KEEP.has(name)) continue;
    env[k] = v;
  }
  env.CLAUDE_CODE_ENTRYPOINT = ENTRYPOINT;
  return env;
}

module.exports = { launchEnv, ENTRYPOINT };
