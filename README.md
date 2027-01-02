<p align="center"><img src="public/cover.jpg" alt="JACE, corrida antigravidade" width="100%"></p>

# JACE

Corrida antigravidade com carros de foguete, no navegador. Sozinho contra bots ou em sala com até 8 pessoas.

## ▶ [Jogar agora](https://zraiden113-ux.github.io/Jace/)

```text
https://zraiden113-ux.github.io/Jace/
```

Não precisa instalar nada nem criar conta.

## Adicionar no VeyVox

Quem administra o servidor abre a tela de jogos, adiciona um jogo por endereço, cola este link e aprova as permissões:

```text
https://raw.githubusercontent.com/zraiden113-ux/Jace/main/manifest.json
```

Quem já tem o JACE instalado por este endereço recebe a versão nova sozinho, depois que alguém da administração aprovar
a permissão nova.

Depois disso, quem está na chamada de voz entra pelo cartão do jogo, sem código de sala e com o nome do VeyVox.

| Permissão | Para quê |
|---|---|
| `voice.presence` | saber quem está na chamada |
| `profiles.read` | mostrar o nome de cada pessoa |
| `realtime.data` | trocar a posição dos carros durante a corrida |
| `realtime.direct` (opcional) | ligação direta entre os computadores, com menos atraso |

Se quem criou a sala sair, outra pessoa passa a comandar. O JACE não dá XP no ranking do servidor.

## Jogar com amigos no navegador

1. Uma pessoa clica em **Criar sala** e manda o código, ou o link do botão **Convidar**.
2. Os outros clicam em **Entrar em uma sala**, ou só abrem o link.
3. Cada um arruma o carro e marca **Estou pronto**. Quem criou a sala escolhe a pista e larga.

Quem chega no meio de uma corrida entra na próxima. As pessoas se ligam direto umas às outras, então uma rede
muito fechada, como a de algumas empresas, pode impedir a entrada.

## O que tem

![A garagem](docs/garagem.jpg)

- **20 carros** com velocidade, aceleração, curva, aderência e turbo diferentes, todos com foguetes laterais no lugar das rodas.
- **Garagem** com 30 cores, 8 acabamentos, 15 adesivos, 8 foguetes, aerofólio, carroceria, capô, teto, escape, luzes, vidros e número.
- **Som no porta-malas**, da dupla de 12 ao paredão. É só estética: aparece na garagem e na sala, e a corrida nem carrega.
- **5 itens**: turbo, míssil, mina, escudo e pulso. Dá para correr sem eles.
- **Bots** em três níveis.

| Pista | Onde fica | Dificuldade |
|---|---|---|
| Baía Solar | Ponte do Recôncavo, Bahia | 1 de 5 |
| Mata Viva (nova) | Alto Rio Negro, Amazonas | 2 de 5 |
| Órbita Zero | Estação Alcântara, baixa órbita | 3 de 5 |
| Garganta Rubra (nova) | Cânion do Xingó, Sergipe | 3 de 5 |
| Neon 88 | Avenida suspensa, São Paulo | 4 de 5 |
| Geleira Aurora (nova) | Base Comandante Ferraz, Antártida | 4 de 5 |
| Forja do Diabo (nova) | Siderúrgica Abissal, sob o Atlântico | 5 de 5 |

![Uma corrida](docs/corrida.jpg)

## Controles

| | Teclado | Controle | Celular |
|---|---|---|---|
| Acelerar | W ou ↑ | RT ou A | automático |
| Frear e dar ré | S ou ↓ | LT | Freio |
| Virar | A D ou ← → | analógico ou direcional | barra da esquerda |
| Derivar | Espaço ou Shift | RB ou B | Deriva |
| Usar o item | E, X ou Enter | X ou Y | Item |
| Olhar para trás | C ou Q | LB | |
| Pausar | Esc ou P | Start | botão no canto |

Segure a deriva na curva e solte para ganhar turbo. Quanto mais longa a deriva, maior o turbo.

Travando? Em **Ajustes**, mude os gráficos para Médio ou Leve. Com a nitidez automática ligada, o jogo já reduz
sozinho quando isso ajuda.

## Desenvolver

Precisa do [Node.js](https://nodejs.org) 24.

```bash
npm install
npm run dev      # abre em http://localhost:5173
npm test         # regras, pistas e rede
npm run build    # confere os tipos e gera dist/
npm run pack     # depois do build, monta o pacote do VeyVox em release/
npm run veyvox   # depois do build, ensaia duas pessoas numa chamada em http://localhost:5190
```

| Pasta | O que tem |
|---|---|
| `src/sim` | física, pistas, carros, itens e bots, sem nada de tela |
| `src/net` | salas, relógio comum e movimento dos outros carros |
| `src/three` | carros, mundos, garagem, efeitos e câmera |
| `src/ui` | menus e painel da corrida |
| `src/veyvox`, `plugin` | a ligação com o VeyVox, na página e no servidor |

Feito com Three.js, React, PeerJS e Vite. As músicas são compostas por código, em `tools/music.mjs`.

### Publicar

- **Site:** cada envio para `main` testa e publica no GitHub Pages. Na primeira vez, em Settings, Pages, escolha **GitHub Actions** em Source.
- **VeyVox:** uma etiqueta com a mesma versão do `package.json` publica a release e atualiza o `manifest.json` da `main`:

```bash
git pull
npm version patch    # sobe a versão, faz o commit e cria a etiqueta
git push origin main --follow-tags
```

O `manifest.json` é escrito pela publicação. Não precisa mexer nele.
