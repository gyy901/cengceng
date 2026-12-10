// 零依赖语法检查：npm run check
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'src', 'js');
const files = (await readdir(dir)).filter(f => f.endsWith('.js')).sort();
let failed = 0;

for (const file of files) {
  const code = await readFile(path.join(dir, file), 'utf8');
  try {
    new vm.Script(code, { filename: `src/js/${file}` });
    console.log(`✓ ${file}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${file}: ${e.message}`);
  }
}

console.log(`\n${files.length - failed}/${files.length} 个脚本语法检查通过`);
process.exit(failed ? 1 : 0);
