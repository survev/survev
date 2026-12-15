# Modo Arena (1v1 · 2v2 · 3v3, peer to peer)

Partidas curtas por rodadas em mapas pequenos. Quem cria a sala hospeda a partida no próprio
navegador; os outros jogadores conectam direto nele via WebRTC. O servidor só é usado para os
jogadores se encontrarem (código da sala) e trocarem os dados de conexão.

## Como jogar

1. No menu principal, clique em **Arena 1v1 · 2v2 · 3v3**.
2. Escolha o kit e o modo e clique em **Create room**. Compartilhe o código de 5 letras.
3. Os amigos clicam em **Arena**, digitam o código e clicam em **Join room**, depois em **Ready**.
4. Com os dois times completos e todos prontos, o anfitrião clica em **Start match**.

Regras:

- Cada time nasce em um lado oposto do mapa (o ângulo muda a cada rodada).
- Cada jogador recebe o kit escolhido (armas, colete, capacete, mochila, cura e granadas).
- A rodada começa quando todos conectam, com 3 segundos de contagem em que ninguém se move.
- O gás fecha rápido (a rodada dura no máximo ~1:30).
- A rodada termina quando só sobra um time vivo (nos modos em equipe, jogadores derrubados podem
  ser reanimados, como no modo normal). Se todos morrerem juntos, é empate.
- Vence a partida quem ganhar 3 rodadas. Entre as rodadas há 6 segundos de intervalo.

Kits disponíveis: Assault (AK-47 + M870), Marksman (Mosin + MP5), CQB (SPAS-12 + Vector) e
Rifleman (SCAR-H + MP220). Eles ficam em `client/src/arena/arenaTypes.ts` (`ArenaKits`).

## Arquitetura

```
 Anfitrião (navegador)                                    Convidado (navegador)
 ┌──────────────────────────────────────────┐            ┌──────────────────────────┐
 │ Web Worker: ArenaGame (server/src/game)  │            │ Game (cliente normal)    │
 │   ▲ postMessage                          │            │   ▲ RtcConnection        │
 │ ArenaHostSession ──── canal "game-N" ────┼── WebRTC ──┼───┘                      │
 │   │            └───── canal "ctl" (JSON) ┼────────────┼── ArenaGuestSession      │
 │   └─ LocalConnection ─► Game (cliente)   │            └──────────────────────────┘
 └──────────────────┬───────────────────────┘                       │
                    └────── /arena_signal (WebSocket, só sinalização) ┘
```

- **Simulação autoritativa no anfitrião**: o worker `client/src/arena/host/hostWorker.ts` roda a
  mesma classe `Game` do servidor dedicado (física, armas, dano, gás…), então as mecânicas e a
  sensação de controle são exatamente as do modo normal. Rodar num Web Worker mantém o tick
  estável mesmo com a aba do anfitrião em segundo plano.
- **Mesmo protocolo de rede**: cada rodada abre um canal de dados WebRTC confiável e ordenado com o
  protocolo binário normal do jogo. O cliente só troca o `WebsocketConnection` por um
  `RtcConnection` (`Game.tryJoinGameWithConnection`). O anfitrião joga pelo `LocalConnection`,
  sem passar pela rede.
- **Regras da arena**: `client/src/arena/host/arenaGame.ts` (`ArenaGame extends Game`) cuida dos
  tokens de entrada por jogador, dos grupos dos times, do nascimento em lados opostos, dos kits,
  da contagem inicial e do fim da rodada.
- **Mapa**: `shared/defs/maps/arenaDefs.ts` (mapa `arena`) tem cerca de 160×160 (200×200 no 3v3),
  sem rios, prédios nem aviões, e define estágios de gás próprios (`gameConfig.gasStages`).
- **Sinalização**: `server/src/arenaSignal.ts`, uma rota WebSocket `/arena_signal` no servidor de
  API que só repassa oferta, resposta e candidatos ICE dentro da sala. Nenhum tráfego de jogo
  passa por ela.
- **Código do servidor no navegador**: `client/vite-plugins/arenaHostPlugin.ts` troca
  `server/src/config.ts` (que usa `fs`) por `client/src/arena/host/serverConfig.ts`. O
  `node:util` usa o alias `nodeUtilShim.ts` definido em `vite.config.mts`.

Ganchos adicionados ao jogo base (sem mudar o comportamento dos modos normais):

- `Game.onPlayerJoined(player, joinData)`, chamado depois que o jogador entra e recebe o loadout.
- `JoinTokenData.arenaSlot`.
- `MapDef.gameConfig.gasStages` (opcional; sem ele, valem os estágios normais).
- Os valores padrão de `config.ts` foram para `configDefaults.ts`, que não depende do Node.

## Rodando localmente

```sh
pnpm install
# survev-config.hjson na raiz, sem banco de dados:
#   { database: { enabled: false } }
pnpm dev:api      # servidor de API + sinalização da arena (porta 8000)
pnpm dev:client   # cliente (porta 3000)
```

O servidor de jogo dedicado (`pnpm dev:game`) não é necessário para a arena.

Para testar sozinho, abra duas abas: uma cria a sala e a outra entra com o código.

## Conectividade (STUN/TURN)

Por padrão é usado o STUN público `stun:stun.l.google.com:19302`, que resolve a maioria das
redes domésticas. Atrás de NATs simétricos ou redes corporativas, a conexão direta pode falhar
("P2P connection failed"). Nesse caso é preciso um servidor TURN. Para configurar outros
servidores ICE sem recompilar, rode no console do navegador:

```js
localStorage.setItem("survev_arena_ice_servers", JSON.stringify([
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "turn:seu-servidor:3478", username: "user", credential: "pass" },
]));
```

## Produção

O `nginx.conf` do repositório já encaminha o WebSocket `/arena_signal` para o servidor de API,
como faz com `/team_v2`.

## Limitações conhecidas

- O anfitrião tem a autoridade (e latência zero). Se ele sair, a partida acaba para todos.
- Não há migração de anfitrião nem reconexão no meio de uma rodada. Quem cair volta na próxima
  rodada, se ainda estiver na sala.
- As partidas de arena não salvam estatísticas no banco de dados.
