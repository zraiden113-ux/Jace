/** Monta o pacote do VeyVox em release/: rode depois de `npm run build`. Sem datas, o mesmo conteúdo dá o mesmo pacote. */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = new URL('../', import.meta.url), { version, repository } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const dist = fileURLToPath(new URL('dist/', root));
const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name)).map((full) => ['web/' + relative(dist, full).replaceAll('\\', '/'), full]).sort(([a], [b]) => (a < b ? -1 : 1));
if (!files.some(([n]) => n === 'web/index.html')) throw new Error('Rode npm run build antes.');
function header(name, size) {
  if (Buffer.byteLength(name) > 100) throw new Error('Caminho longo demais: ' + name);
  const b = Buffer.alloc(512), octal = (v, at, len) => b.write(v.toString(8).padStart(len - 1, '0') + '\0', at, 'ascii');
  b.write(name, 0, 'utf8'); octal(0o644, 100, 8); octal(0, 108, 8); octal(0, 116, 8); octal(size, 124, 12); octal(0, 136, 12);
  b.fill(' ', 148, 156); b.write('0', 156, 'ascii'); b.write('ustar\0' + '00', 257, 'ascii');
  b.write(b.reduce((s, v) => s + v, 0).toString(8).padStart(6, '0') + '\0 ', 148, 'ascii');
  return b;
}
const blocks = [];
for (const [name, full] of [['server.mjs', new URL('plugin/server.mjs', root)], ...files]) {
  const data = readFileSync(full);
  blocks.push(header(name, data.length), data, Buffer.alloc((512 - (data.length % 512)) % 512));
}
const bundle = gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]), { level: 9 }), name = `jace-plugin-${version}.tar.gz`, home = repository.url;
const manifest = {
  schemaVersion: 1, apiVersion: 1, id: 'jace', name: 'JACE', version,
  description: 'Corrida antigravidade com carros de foguete. Sete pistas, vinte carros, garagem completa, itens e bots, para até 8 pessoas na chamada.',
  author: 'Jace', license: 'UNLICENSED', homepage: home, minPlayers: 1, maxPlayers: 8,
  permissions: ['voice.presence', 'profiles.read', 'realtime.data'], optionalPermissions: ['realtime.direct'],
  capabilities: { ranking: false, bots: true },
  bundle: { url: `${home}/releases/download/v${version}/${name}`, sha256: createHash('sha256').update(bundle).digest('hex'), sizeBytes: bundle.length },
  entry: { server: 'server.mjs', client: 'web/index.html', icon: 'web/icon.png', cover: 'web/cover.jpg' },
};
mkdirSync(new URL('release/', root), { recursive: true });
writeFileSync(new URL('release/' + name, root), bundle);
writeFileSync(new URL('release/manifest.json', root), JSON.stringify(manifest, null, 2) + '\n');
console.log(`${name}: ${files.length + 1} arquivos, ${(bundle.length / 1e6).toFixed(1)} MB`);
