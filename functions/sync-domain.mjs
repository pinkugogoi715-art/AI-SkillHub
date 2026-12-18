/* Keeps functions/domain.js identical to assets/js/domain.js.
   Firebase only uploads the functions/ folder, so the shared rules file is
   copied next to the functions. Run:  npm run sync-domain  (inside functions/) */
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'assets', 'js', 'domain.js');
const dest = join(here, 'domain.js');

copyFileSync(src, dest);
console.log('Synced domain.js → functions/domain.js');
