import { cp, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const pdf = path.join(root, 'node_modules/pdfjs-dist');
const target = path.join(root, 'public/vendor/pdfjs');
await mkdir(target, { recursive: true });
for (const file of ['pdf.mjs', 'pdf.worker.mjs']) {
    await copyFile(path.join(pdf, 'legacy/build', file), path.join(target, file));
}
for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
    await cp(path.join(pdf, dir), path.join(target, dir), { recursive: true });
}
await copyFile(path.join(pdf, 'LICENSE'), path.join(target, 'LICENSE'));
await mkdir(path.join(root, 'public/vendor/supabase'), { recursive: true });
await copyFile(path.join(root, 'node_modules/@supabase/supabase-js/dist/umd/supabase.js'),
    path.join(root, 'public/vendor/supabase/supabase.js'));
await copyFile(path.join(root, 'node_modules/@supabase/supabase-js/LICENSE'),
    path.join(root, 'public/vendor/supabase/LICENSE'));
console.log('Bibliotecas locales sincronizadas: PDF.js 6.5.438 y Supabase 2.119.2.');
