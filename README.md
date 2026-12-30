# gamedeal

Jogos que estão de graça agora, com prazo no horário de Brasília. Fontes: Epic Games, Steam e GamerPower.

- `src/`: site em Angular.
- `collector/`: busca as fontes, junta repetidos e monta o JSON.
- `worker/`: Cloudflare Worker que roda o coletor de hora em hora, guarda o JSON no KV e o entrega ao site.

## Desenvolvimento

```bash
npm install
npm start            # coleta os jogos e abre em http://localhost:4200
npm test             # testes do site
npm run test:worker  # testes do coletor e do Worker
```

Para rodar como na Cloudflare, use `npm run cf:dev`. O KV local começa vazio: abra
`http://localhost:8787/__scheduled?cron=5+*+*+*+*` para disparar a primeira coleta.

## Publicação

```bash
npx wrangler login
npm run cf:deploy
```

O primeiro deploy cria o KV. O site mostra erro até a primeira coleta, que roda no minuto 5 de cada
hora. Para não esperar, envie os dados locais:

```bash
npm run fetch
npx wrangler kv key put free-games --binding FEED --remote --path .local-data/free-games.json
```
