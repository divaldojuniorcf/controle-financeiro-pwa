# HANDOFF: Vérano Finance (antigo Controle Financeiro, PWA)

Resumo para continuar o trabalho em outra conversa (no computador ou no Claude do celular). Detalhes de uso e
manutenção estão no `README.md`. **Este arquivo está no GitHub: nunca coloque nele senhas, códigos de convite,
chaves, e-mail ou dados financeiros.**

## Objetivo

App web instalável (PWA) para iPhone que reproduz a planilha **Controle FInanceiro.xlsm** (aba Especificação,
seções 1 a 11) e foi ganhando funções além dela. Nome do app: **Vérano Finance**. Uso pessoal e de alguns amigos
(por convite), sem App Store. Dados financeiros só no aparelho, cifrados.

- App: https://divaldojuniorcf.github.io/controle-financeiro-pwa/
- Servidor (convites, lembretes, avisos e transcrição do áudio): https://controle-financeiro-lembretes.divaldojuniorcf.workers.dev
- Administração: `…workers.dev/admin` (a senha fica só no computador da usuária, em `servidor/.senha-admin.txt`)
- Repositório (público): https://github.com/divaldojuniorcf/controle-financeiro-pwa

## Como a usuária trabalha (combinado em 12/2026)

- A usuária não é programadora: falar em português simples. Se faltar regra ou houver escolha de comportamento,
  **perguntar antes**; não inventar regra de negócio.
- Ela às vezes pede mudanças ao **Claude do celular**. Ele deve subir numa **branch separada** (nunca direto na `main`),
  seguindo este arquivo. Depois, a sessão do **computador** confere a branch (diff, segredos, tipos, testes, build,
  teste no navegador com convite e `dados.json`), pergunta sobre a tela de novidades, junta na `main` e publica.
- Só o computador consegue: publicar o servidor (`wrangler` logado lá), usar a senha de administração e o `dados.json`.
- Ao terminar cada pedido: dizer o que foi feito, o que foi testado, o que não deu para testar e como testar no iPhone.
- Manter este arquivo atualizado quando algo importante mudar.

## Stack

- **App:** TypeScript + React 18 + Vite 6, `vite-plugin-pwa` (Workbox), Recharts, `idb` (IndexedDB), Vitest, ZXing (leitor
  de código, carregado só ao abrir a câmera). Node 26.
- **Servidor:** Cloudflare Worker (plano grátis) + KV (`DISPOSITIVOS`), cron a cada 5 min, Web Push com VAPID (push vazio),
  Workers AI (`AI`, Whisper) para o áudio.
- **Publicação:** GitHub Actions → GitHub Pages (`.github/workflows/publicar.yml`; roda os testes antes). Servidor:
  `npx wrangler deploy` na pasta `servidor/`.

## Estrutura

```
src/core/        regras puras + testes (__tests__): datas, numeros, itens (chave da baixa), contas (filtros, pesquisa),
                 baixas, recorrencia (parcelas mensal/semanal, alterar as próximas), investimentos, dashboard, lembretes,
                 pagamento (Pix/boleto), leitura (código pela câmera), fala (frase → gasto), moeda (campo de valor),
                 possoComprar, orcamento, biometria (oferta do Face ID), limpeza, csv, backup, importacao, tipos
src/storage/     db (IndexedDB), cripto (chave dos dados + embrulhos), biometria (passkey/PRF), arquivos
src/app/         estado (abertura, PIN, convite, novidades), App (abas), convite, notificacoes, transcricao (gravação),
                 novidades.json (texto da tela de novidades), liberacao, plataforma, transferencia
src/ui/          componentes (inclui Marca e CampoValor), graficos (7), estilo.css, Abertura (animação), LeitorCodigo,
                 telas/ (Dashboard, Contas, PagasRecebidas, Lancamentos, Investimentos, Parametros, Instantaneas,
                 PossoComprar, Orcamento, Pin, Convite, Novidades, BoasVindas)
public/sw-push.js   push → notificação (lembretes 15h/8h e aviso de atualização)
public/marca/       recortes da logo original (gerados por scripts/recortar-logo.mjs)
servidor/src/    index (rotas), convites, agenda, avisos, vapid, admin (página /admin), transcricao (áudio → texto)
scripts/         recortar-logo.mjs, gerar-icones.mjs, gerar-chaves-vapid.mjs, logo-original/ (logo da usuária)
```

**Só no computador (fora do Git, nunca publicar):** `dados.json`, a planilha, `especificacao.md`,
`src/core/__tests__/referencia.test.ts` (valores da seção 10), `servidor/.segredos.json` (chave VAPID privada),
`servidor/.senha-admin.txt`, `.vite/` (certificado de teste).

## O que já funciona (publicado)

- **Planilha:** as 7 telas, baixa ✔/desfazer, os 7 gráficos, diagnóstico, backup JSON/CSV e aviso de 30 dias sem backup.
- **Convites:** todo aparelho precisa de convite (1 por aparelho). Bloquear, liberar e excluir em `/admin`. Sem internet: 7 dias.
- **Segurança:** PIN + código de recuperação ("Esqueci o PIN"); Face ID/Touch ID (passkey com PRF, iOS 18+), que abre
  sozinho na tela do PIN (depois da animação de abertura); oferta de ativar depois do PIN (Ativar / Agora não / Não
  perguntar mais, em `ui.naoOferecerBiometria`); bloqueio depois de 1 min em segundo plano.
- **Lembretes:** 15h da véspera e 8h do dia (nomes, sem valores). O servidor só conhece horários.
- **Lançamentos:** Repetir = Mensal ou Semanal + número de vezes ("(1/N)"); ao editar uma parcela, pergunta "alterar as
  próximas?" (leva valor, nome, categoria, tipo, Pix e a mudança de dia; não mexe nas pagas); Duplicar; pesquisa por nome;
  código Pix/boleto com "Pagar" (copia) e **Ler pela câmera** (boleto ITF 44 e QR Pix; confere os dígitos, converte em
  linha digitável, preenche valor e vencimento; fator de vencimento com a base nova de 22/02/2025).
- **Oferta de ativar os lembretes ao abrir** (`src/core/ofertaNotificacoes.ts`, tela `OfertaNotificacoes` em `Pin.tsx`): depois de entrar com o PIN (e depois da oferta do Face ID), igual à do Face ID: volta a cada entrada até ativar ou "Não perguntar mais" (`ui.naoOferecerNotificacoes`); "Agora não" só pula desta vez; desativar em Parâmetros conta como não perguntar. Não aparece sem suporte (iPhone fora do app da Tela de Início) nem com permissão já recusada no aparelho. No navegador de teste a permissão vem "denied": para ver a tela, sobrescrever `Notification.permission` para "default" antes de digitar o PIN; nunca tocar em "Ativar lembretes" nos testes.
- **Marcar vários (Contas a Pagar/Receber):** botão "Marcar tudo"/"Desmarcar tudo" seleciona só as contas VISÍVEIS (respeita a pesquisa) e só as EM ABERTO (sem ✔), decisão da usuária; à mão ainda dá para selecionar uma paga (aplicar desfaz a baixa). Mostra "N selecionadas · total R$" somando só os selecionados visíveis (`chavesParaMarcarTudo`, `totalDosMarcados` em `src/core/contas.ts`).
- **Investimentos em % do CDI** (`src/core/cdi.ts`, `src/app/cdi.ts`): "Como rende" = % ao ano ou % do CDI (`pctCDI`, 1,1 = 110%). Como bancos/corretoras: cada dia útil rende o CDI DAQUELE dia (série 12 do Banco Central, buscada direto pelo app em `api.bcb.gov.br`, que permite CORS; dado público, sem dados da usuária; cópia no IndexedDB `dados/serieCDI`, atualizada 1x por dia). Depois do último dia publicado e nas projeções, usa o último CDI em dias úteis (seg. a sex., sem feriados). Sem série ainda, rende 0. Taxa equivalente ao ano (base 252) e ao mês aparecem na tela. Os em % ao ano não mudaram.
- **Tipo e nome do investimento:** `tipo` (lista editável em Parâmetros, `tiposInvestimento`, padrão em `TIPOS_INVESTIMENTO_PADRAO`) e o campo `ativo` virou "Nome (para que é)". Totais "Por nome" e "Por tipo" (só aportes até hoje). Tipo e % do CDI vão no backup e no CSV (CSV antigo de 5 colunas ainda importa).
- **Investimentos:** aporte pode repetir (Mensal ou Semanal, N vezes, "(k/N)" no nome; a data de resgate é a mesma para todos); ao editar um, pergunta "alterar os próximos?" (não mexe nos já pagos). Regras em `recorrencia.ts` (`gerarAportes`, `alterarProximosAportes`).
- **Pesquisa por nome** (`CampoPesquisa` + `pesquisarPorNome` em `contas.ts`): Lançamentos (descrição), Orçamento (categoria) e Investimentos (ativo); Contas a Pagar/Receber têm a própria.
- **Campos de valor (R$):** como app de banco (dígitos entram pelos centavos, teclado numérico).
- **Contas a Pagar/Receber:** Visualizar = Data/mês atual, Mês escolhido (◀ ▶), Período (De/Até; vazio = dia 1 até
  hoje) ou Todas; calendário com bolinhas; pesquisa por nome.
- **Dashboard:** saldo acumulado do dia 1 até a data; gráficos só com categorias que têm valor (do maior para o menor).
- **Contas instantâneas:** segurar o botão redondo (embaixo, à direita) para gravar; o áudio vai para o servidor e volta
  texto; à vista entra pago, cartão entra na fatura.
- **Posso comprar?:** limite próprio (padrão 95%, separado do Dashboard, 90%); sugere a entrada a mais no Pix e no cartão.
- **Orçamento** (aba própria; `src/core/orcamento.ts`): valor por mês para categorias de saída, de um mês até outro ou sem fim; se dois valem no mesmo mês, vale o último cadastrado; gasto = tudo que vence no mês (pago ou em aberto); aviso a partir de 80%, estourado acima de 100%. O Dashboard mostra "ORÇAMENTO DO MÊS" depois do diagnóstico (sem orçamento, nada aparece; não muda o diagnóstico). Fica no backup JSON (`orcamentos`); não está no CSV.
- **Categorias** sem limite de quantidade. **Limpar dados** em Parâmetros (apaga lançamentos, baixas e investimentos; pede PIN).
- **Novidades:** a tela só aparece depois que a dona libera em `/admin`; a notificação de atualização é opcional.
  **Situação em 18/12/2026:** a última versão de novidades é a `2026-12-19` (aba Orçamento), já liberada pela usuária; não há novidade esperando liberação. Próxima entrada em `novidades.json` precisa de `versao` maior que `2026-12-19`.
- **Marca Vérano Finance:** logo ORIGINAL da usuária (`scripts/logo-original/`), recortada por `node scripts/recortar-logo.mjs`
  em `public/marca/` (ela rejeitou redesenhos: usar sempre os recortes). Ícone com o V prateado (`npm run icones`); nome
  sugerido na Tela de Início "Vérano Finance"; animação de abertura (só ao abrir do zero; um toque pula); marca pequena
  no topo das telas. Visual: base preto/grafite/cinza, roxo de destaque (`--destaque`) e campos editáveis em roxo,
  filtros em lilás; gráficos coloridos.
- Atualização automática do app (recarrega quando chega versão nova). Testes: 144 automáticos (`npm test`).

## Decisões importantes

- **Fidelidade à planilha:** a chave da baixa é igual à da planilha (vírgula decimal, 15 dígitos), para as baixas importadas valerem.
- **Mudanças pedidas pela usuária em relação à planilha:** bloco da data no Dashboard soma do dia 1 até a data; parcelas
  criadas na hora em vez da recorrência de "meses futuros" (`mesesRecorrencia` oculto); Pix se repete nas parcelas, boleto
  não; categorias sem o limite 12/8 (anotado no `referencia.test.ts` local).
- **Privacidade:** o servidor não guarda dados financeiros (lembretes: só horários; convites: código + id aleatório). Exceção
  escolhida pela usuária: o áudio vai para `/transcrever` (Whisper), que devolve só o texto e não guarda nada; exige convite;
  150 áudios por aparelho/dia.
- **Criptografia v2:** chave sorteada cifra os dados, embrulhada pelo PIN, pelo código de recuperação e pela passkey.
- **Posso comprar?:** não pode se as saídas do mês chegarem ao `limitePossoComprar` ou, no Pix, se o saldo do dia 1 até a
  data ficar negativo. Contas vencidas não impedem (viram observação).
- **Commits:** autor `divaldojuniorcf <…@users.noreply.github.com>` e terminar com
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Combinados com a usuária

- **Antes de publicar,** mandar a lista do que mudou (novidades × correções); ela escolhe o que entra em
  `src/app/novidades.json` (muitas vezes escolhe publicar sem novidade).
- **Ela libera** a tela de novidades e **ela dispara** a notificação em `/admin`. Nunca liberar nem notificar por ela.
- **Testes no navegador:** criar um convite de teste pela API de administração e excluí-lo no fim; servir o `dados.json`
  uma vez em 127.0.0.1; apagar o IndexedDB no fim. Nunca clicar no microfone, na câmera nem no Face ID (abrem o microfone,
  a webcam e o Windows Hello do computador).

## Pendências e bugs conhecidos

- **Não testado em iPhone real:** gravar segurando o botão de áudio, leitor pela câmera, se o iOS deixa chamar o Face ID
  sem toque (se não deixar, o botão continua), lembretes nos horários novos.
- **Permissão de microfone e câmera:** no app instalado, o iOS pede de novo a cada abertura (limite do WebKit). Só um app
  nativo resolve (ver "App Store" abaixo).
- **Recuperação do PIN por e-mail:** não feita; exige domínio próprio.
- **`wrangler` 3.99** desatualizado (aviso para ir à v4). **CSV de Lançamentos** não exporta `formaPagamento`.
- **GitHub Pages** já falhou por instabilidade ("No artifacts named github-pages"); um commit vazio republica. A API do
  GitHub sem login tem limite baixo (60/h).
- **Em testes automatizados,** `confirm()` é respondido "Cancelar" pelo painel do navegador; para testar fluxos com
  confirmação, sobrescrever `window.confirm` só durante o teste.
- **App Store (conversado, não iniciado):** caminho seria Capacitor + recursos nativos (Face ID direto, permissões uma vez),
  conta Apple (US$ 99/ano), build por GitHub Actions macOS, atualizações diretas para a parte web. Monetização conversada:
  recomendação de "grátis + Premium" em vez de anúncios (privacidade).

## Como fazer uma atualização (passo a passo)

1. **Entender e combinar:** se faltar regra ou houver escolha de comportamento, perguntar antes.
2. **Regra nova vai para `src/core`** (TypeScript puro) com teste em `src/core/__tests__`. A interface fica em `src/ui`.
3. **Conferir:** `npx tsc -p tsconfig.json`, `npm test`, `npm run build`. Tipos do servidor:
   `npx tsc --noEmit --strict --noUncheckedIndexedAccess --target es2022 --lib es2022,dom --module esnext --moduleResolution bundler --skipLibCheck servidor/src/index.ts`
4. **Testar no navegador** (computador, em tamanho de celular): `npx vite --port 5173 --strictPort`. O fluxo exige
   convite: criar um de teste por `POST /admin/api/convites` (header `Authorization: Bearer <senha>`, body
   `{"nome":"teste-x"}`), "Usar aqui no navegador", importar o `dados.json` (servido uma vez em `http://127.0.0.1:5199/`) e
   criar um PIN. No fim: excluir o convite (`POST /admin/api/convites/<CODIGO>/excluir`), apagar o IndexedDB
   `controle-financeiro` (com a página fora do app, ex.: `/icon-192.png`) e encerrar os servidores locais.
5. **Mandar à usuária a lista do que mudou** e atualizar `src/app/novidades.json` com o que ela escolher (entrada nova no
   topo, `versao` = data `aaaa-mm-dd` maior que a anterior).
6. **Publicar o servidor** (se mudou `servidor/`): na pasta `servidor`, `npx wrangler deploy`.
7. **Publicar o app:** commit e `git push` na `main`. O GitHub Actions testa, faz o build e publica. Conferir que concluiu
   e que o site publicado tem o texto novo.
8. **Avisar a usuária:** o que foi publicado e como testar no iPhone (fechar e abrir o app).

## Cuidados com este ambiente

- **Windows:** PowerShell ou Git Bash. Arquivos com CRLF: para trocas de várias linhas, prefira a ferramenta de edição ou
  um script Node que normalize `\r\n`. Cuidado: em `node -e '...'` dentro do Bash, barras invertidas de regex (`\d`, `\/`)
  somem; conferir depois ou usar a ferramenta de edição.
- **`dados.json`** é uma foto da planilha em 17/11/2026: em datas posteriores há contas "vencidas" sem ✔. Para os valores
  de referência, fixe Hoje = 17/11/2026 em Parâmetros.
