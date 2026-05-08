const express = require('express');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

// Find the nearest git repo by walking up from the server file's directory
function findGitRoot(startDir) {
  let dir = startDir;
  while (true) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break; // reached filesystem root
    dir = parent;
  }
  // fallback: use process.cwd()
  return process.cwd();
}
const GIT_ROOT = findGitRoot(__dirname);
console.log(`Using git repo at: ${GIT_ROOT}`);

// Allow any localhost origin (dev server may use a random port)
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
    // Get all local branches with their upstream and commit info
    const localRaw = execSync(
      'git branch --format=%(refname:short)|%(upstream:short)|%(objectname:short)|%(contents:subject)',
      { cwd: GIT_ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }
    ).trim();

    // Get remote-only branches
    const remoteRaw = execSync(
      'git branch -r --format=%(refname:short)|%(objectname:short)|%(contents:subject)',
      { cwd: GIT_ROOT, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }
    ).trim();

    // Current branch
    let currentBranch = '';
    try {
      currentBranch = execSync('git rev-parse --abbrev-ref HEAD', {
        cwd: GIT_ROOT,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore']
      }).trim();
    } catch (_) {}

    const localBranches = localRaw
      ? localRaw.split('\n').map(line => {
          const [name, upstream, hash, ...msgParts] = line.split('|');
          return {
            name: name.trim(),
            upstream: upstream ? upstream.trim() : null,
            hash: hash ? hash.trim() : null,
            message: msgParts.join('|').trim(),
            type: 'local',
            isCurrent: name.trim() === currentBranch
          };
        })
      : [];

    const remoteNames = new Set(
      localBranches.map(b => b.upstream).filter(Boolean)
    );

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
          // Exclude remotes that are already tracked by a local branch
          .filter(b => !remoteNames.has(b.name) && !b.name.includes('HEAD'))
      : [];

    res.json({
      currentBranch,
      branches: [...localBranches, ...remoteBranches]
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Git branch API running at http://localhost:${PORT}`);
});
