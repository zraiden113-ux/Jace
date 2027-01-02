import { writeFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Só em `npm run dev`: a bancada tira as fotos das pistas e grava em public/. */
const photos: Plugin = {
  name: 'fotos', apply: 'serve',
  configureServer: (server) => void server.middlewares.use((q, r, next) => {
    if (!q.url?.startsWith('/__foto/')) { next(); return; }
    const name = q.url.slice(8), parts: Buffer[] = [];
    if (q.method !== 'POST' || !/^(tracks\/[a-z]+(-p)?|cover|icon|cars)\.(jpg|png)$/.test(name)) { r.statusCode = 404; r.end(); return; }
    q.on('data', (d: Buffer) => parts.push(d)).on('end', () => { const b = Buffer.concat(parts); writeFileSync(new URL('public/' + name, import.meta.url), b); r.end(name + ' ' + Math.round(b.length / 1024) + ' KB'); });
  }),
};

/** Quem mostra a prévia do link só aceita imagem com endereço completo. A publicação informa o endereço em SITE_URL. */
const preview: Plugin = { name: 'previa', transformIndexHtml: (html) => html.replaceAll('%SITE%', process.env.SITE_URL?.replace(/\/?$/, '/') ?? './') };

export default defineConfig({
  // Relativo, para funcionar em https://usuario.github.io/Repositorio/
  base: './',
  plugins: [react(), photos, preview],
  build: { target: 'es2022', chunkSizeWarningLimit: 1600 },
  // As fotos mudam durante a própria sessão da bancada: recarregar apagaria a cena.
  server: { watch: { ignored: ['**/public/**'] } },
});
