import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

export default function cleanup() {
  const python = resolve(
    '..',
    '.venv',
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
  );
  const result = spawnSync(python, ['tests/cleanup_backend.py'], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Could not remove temporary UI test schema');
}
