const express = require('express');
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

// Run a git command using spawnSync (avoids shell % escaping issues on Windows)
function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || `git ${args.join(' ')} failed`);
  return (result.stdout || '').trim();
}

// Walk up from __dirname to find the nearest .git folder
function findGitRoot(startDir) {
  let dir = startDir;
  while (true) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}
const GIT_ROOT = findGitRoot(__dirname);
console.log(`Using git repo at: ${GIT_ROOT}`);

// Allow any localhost origin (Angular dev server may use a random port)
app.use((req, res, next) => {
  const origin = req.headers.origin || '';
  if (origin.startsWith('http://localhost')) {
    res.header('Access-Control-Allow-Origin', origin);
  }
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

app.get('/api/branches', (req, res) => {
  try {
    const fmt = '%(refname:short)|%(upstream:short)|%(objectname:short)|%(contents:subject)';
    const fmtR = '%(refname:short)|%(objectname:short)|%(contents:subject)';

    const localRaw = git(['branch', `--format=${fmt}`], GIT_ROOT);
    const remoteRaw = git(['branch', '-r', `--format=${fmtR}`], GIT_ROOT);

    let currentBranch = '';
    try { currentBranch = git(['rev-parse', '--abbrev-ref', 'HEAD'], GIT_ROOT); } catch (_) {}

    const localBranches = localRaw
      ? localRaw.split('\n').map(line => {
          const [name, upstream, hash, ...msgParts] = line.split('|');
          return {
            name: name.trim(),
            upstream: upstream ? upstream.trim() || null : null,
            hash: hash ? hash.trim() : null,
            message: msgParts.join('|').trim(),
            type: 'local',
            isCurrent: name.trim() === currentBranch
          };
        })
      : [];

    const remoteNames = new Set(localBranches.map(b => b.upstream).filter(Boolean));

    const remoteBranches = remoteRaw
      ? remoteRaw.split('\n')
          .map(line => {
            const [name, hash, ...msgParts] = line.split('|');
            return {
              name: name.trim(),
              upstream: null,
              hash: hash ? hash.trim() : null,
              message: msgParts.join('|').trim(),
              type: 'remote',
              isCurrent: false
            };
          })
          .filter(b => !remoteNames.has(b.name) && !b.name.includes('HEAD'))
      : [];

    res.json({ currentBranch, branches: [...localBranches, ...remoteBranches] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Git branch API running at http://localhost:${PORT}`);
});
