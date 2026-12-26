# App Compra de Gado — Pecuária Jotabasso

PWA (web + iPhone) que substitui o AgriX nas etapas de compra:
oportunidade → mapa de pesagem → negociação → GTA → pedido SAP → desembarque.
Especificação: `CLAUDE.md`. Referências: `referencia/`.

## Estrutura

```
app/                          PWA em React + TypeScript + Vite
  src/dominio/precificacao/   motor da Formação de Preço 2027 (porte exato)
    base-padrao-2027.json     BASE_PADRAO (premissas) copiado da calculadora
    __referencia__/           cópia literal do JS da calculadora, usada nos testes
  src/dominio/compra/         modelo de dados, cálculos, validações, status
  src/dados/banco-local.ts    banco offline (IndexedDB) do celular
  src/integracoes/            pedido SAP, Multbovinos, PDF e Excel (adaptadores isolados)
supabase/migrations/          esquema Postgres (Supabase) com perfis e auditoria
```

## Como testar

```bash
cd app
npm install
npm test          # 115 testes
npm run dev       # abre em http://localhost:5173
```

O que os testes conferem:
- motor de preço idêntico à calculadora em ~25 mil combinações (todas as fazendas,
  categorias, @ de 5 a 20, vários B3/comissão/frete/margem), campo a campo;
- oportunidade 1044: Peso Médio Arrobas 11,056; Valor Total da Arroba R$ 498,60;
  comissão R$ 210,67/cab; custo total R$ 826.875,13;
- mapa: 12.046 kg × RC 50% → 401,53 @;
- recálculo ao mudar a @ negociada antes ou depois da pesagem; SENAR 0,20% por linha;
- soma das linhas = animais pesados; nenhuma carga com mais animais que os pesados;
- GTA recusa machos em categoria de fêmeas e vice-versa;
- desembarque recusa vivos + mortos + faltantes ≠ GTA;
- 200 animais gravados offline e lidos de volta, pendentes de sincronizar;
- bloqueios de status (Gestor acima do máximo, finalizar só com nº SAP e desembarque);
- numeração das oportunidades a partir de 1045 e log de auditoria das alterações.

### Fase 2 — tela da Oportunidade (no navegador ou iPhone)

1. Abra **Oportunidades**: a 1044 de exemplo já vem carregada. A lista tem busca,
   filtros (status, fazenda, Compra Negociada), escolha de colunas, exportação CSV
   e 10 linhas por página.
2. Abra a **1044**: os cards mostram Peso Médio Arrobas 11,056, Média Valor
   Negociado R$ 476,36, comissão R$ 210,67/cab e o Valor Total da Arroba (com SENAR).
3. Mude o **R$/@ negociado** de uma linha: valor, SENAR, custo total e os cards
   recalculam na hora. Cada linha mostra o **máximo da calculadora** e a margem.
4. Linha acima do máximo: troque o perfil (no topo) para **Originador** e tente marcar
   **Compra Negociada = Sim** → o app bloqueia e pede o Gestor. Como **Gestor**, use
   "Aprovar como Gestor", salve e marque Sim: os itens ficam travados.
5. **Não** exige o motivo. Perfis Balanceiro/Recepção/Financeiro só leem.
6. **+ Nova oportunidade**: nasce com uma linha; pede fornecedor e quantidade; recebe
   o próximo número (1045). Anexos aceitam Excel, PDF, Word e fotos.

### Fase 3 — mapa de pesagem na origem (celular, sem internet)

1. Na oportunidade, toque **Mapa de pesagem** (perfil **Balanceiro** ou Gestor).
2. Escolha **carga** e **categoria** uma vez: elas ficam até o operador trocar.
   O sexo acompanha a categoria; tocar no outro sexo gera alerta.
3. Digite o **peso** e aperte **Enter**: grava (com data, hora e usuário automáticos),
   sugere o próximo **ID usual** e volta ao campo de peso. Pode passar do previsto.
4. Peso fora de 100–700 kg ou mais de 25% longe do peso médio da categoria na
   oportunidade (ou da média já pesada da mesma categoria) → alerta; Enter de novo grava.
   ID repetido é recusado. Toque num animal da lista para **corrigir** ou **excluir**
   (fica no log de auditoria; o excluído sai dos totais).
5. Totais: cabeças pesadas × previstas, peso médio, **Total de Arrobas**
   (peso vivo × RC da linha ÷ 15), Peso Médio Arrobas, e tabela por carga × categoria.
6. **Importar arquivo da balança** (CSV/TXT): só o peso, ID e peso, ou com cabeçalho
   ID; Peso; Categoria; Carga. O formato real da balança ainda precisa ser confirmado.
7. Só aparecem as categorias da oportunidade. Se uma categoria passa do previsto, as
   linhas dela seguem o mapa na hora; a quantidade criada na oportunidade continua
   visível (pesadas / criadas).
8. **Concluir pesagem** volta para a oportunidade com as linhas já ajustadas (uma por
   categoria × carga, raça, RC e R$/@ das linhas atuais) e status **Linhas ajustadas**.
   O **peso médio de cada linha passa a ser o real** e valor, SENAR, @ e cards recalculam.
9. Tudo grava no aparelho (IndexedDB) e fica pendente de sincronizar até o Supabase
   ser ligado.

### Calculadora → oportunidade (previsto × realizado)

1. Em **Calculadora**, o resultado mostra a **data prevista de abate** (embarque + 7 dias +
   dias na fazenda) e o contrato da B3 do mês. Os dois **+** abrem as premissas zootécnicas e o
   detalhamento do cálculo (ciclo, custo, formação do preço, juros e margem líquida).
2. Informe a categoria da GTA e, se quiser, as cabeças; toque **Salvar cálculo** e depois
   **Criar oportunidade com este cálculo**: a oportunidade nasce com fazenda, B3,
   distância, comissão e uma linha (categoria, raça, peso = @ × 30, R$/@ B3).
3. Na oportunidade aparece o painel **Previsto (calculadora) × realizado**: cabeças, @,
   B3, R$/@ máximo × negociado e margem. O histórico fica na tela da Calculadora.
4. Tipo da compra: **Compra** ou **Boitel**. A coluna de referência dos itens chama
   **R$/@ B3**.

### Fase 4 — negociação e cadastros do SAP

1. Na oportunidade, marque **Compra Negociada = Sim**: a negociação é aberta e aparece o
   botão **Negociação ›** (e o menu **Negociações**, em tabela).
2. Abas **Geral, Transportadora, Dados financeiros, Comissionado, Aparte e venda, GTAs, Resumo e
   Anexos**. Quantidade, valor por animal, valor total, preço e quantidade de @, peso
   médio inicial (da pesagem), frete (total, por cabeça, por @), comissão (total e por
   cabeça) e condição de pagamento vêm da oportunidade, travados. Banco, agência, conta,
   titular e CPF/CNPJ vêm do cadastro do SAP, só leitura (testemunhas não aparecem).
3. Editáveis: data de embarque, observações, campos de **boitel** (só se a compra for
   boitel), data de pagamento e data de pagamento da comissão.
4. **Parcelas** seguem a condição de pagamento, contando os dias a partir da data de
   embarque (ex.: 30/60 DIAS com embarque em 10/01 → 09/02 e 11/03).
5. **Aprovar negociação** exige Compra Negociada = Sim, R$/@ em todas as linhas, data de
   embarque, condição de pagamento e, se acima do máximo, a aprovação do Gestor. A
   oportunidade vai para **Negociação aprovada**. O Gestor pode **Reabrir** enquanto não
   houver GTA vinculada. Tudo vai para o log de auditoria.
6. **Cadastros**: importe a planilha de BPs e a de condições de pagamento exportadas do
   SAP (CSV com ";"; **Baixar modelo** mostra as colunas). O mesmo BP importado de novo é
   atualizado. Condição que ainda não existe no SAP pode ser criada como
   "Pendente no SAP".
7. **Transportadora → Animais por carreta**: uma linha por categoria e quantidade em cada
   carreta; placa e motorista opcionais. **Montar** sugere pelas cargas da pesagem. O app não
   deixa passar da quantidade negociada. Pode ser alterado depois de aprovada.
8. **Aparte e venda**: separa por sexo e raça e divide em lotes de até 150 animais, do mais
   pesado ao mais leve (250 cab. = 125 + 125). Um grupo que cabe numa baia só é dividido se a
   média dos lotes diferir 30 kg ou mais e cada um tiver ao menos 1/3 da baia. Em **Quantidade
   de apartes** dá para escolher quantos lotes fazer (mínimo de um por sexo e raça). Os números
   são editáveis. Cada baia passa pelo motor da calculadora com
   o seu peso médio e mostra dias, data de abate e contrato da B3. A tabela por mês mostra @,
   contratos (330 @), preço de equilíbrio e lucro com o preço da B3 digitado.

### Fase 5 — GTA de compra

1. Com a negociação aprovada: aba **GTAs → + Nova GTA**. Vem preenchida com o que ainda falta
   pôr em GTA. Informe número, série, emissão e validade. O menu **GTAs** lista todas.
2. Categoria de fêmeas só aceita fêmeas e de machos só machos. Diferença para a negociação é
   só aviso. Ao salvar já fica vinculada, sem aprovação. Depois de desembarcada, não muda.

### Fase 6 — desembarque (celular, sem internet)

1. Menu **Desembarque** (perfil **Recepção**): só GTAs pendentes. Toque numa GTA e lance vivos,
   mortos e faltantes por categoria (**Todos vivos** preenche de uma vez). A soma tem que ser
   igual à GTA; o que passar vai em **Excedentes**.
2. Tipo de destino, destino e lote de recepção (opcional) são definidos aqui. Gravar já
   encerra. Correção só pelo Gestor, com registro no log.

### Fase 7 — pedido SAP, Multbovinos e fechamento

1. Na negociação aprovada: **Pedido SAP e fechamento ›**. Linhas do pedido com SENAR por linha
   (exporta CSV) e campo do **nº do pedido** (10 dígitos, começa com 45).
2. **Entrada individual no Multbovinos**: um animal por linha com o peso da origem. Se houve
   morto ou faltante, informe os IDs que não entraram. As colunas ficam em
   `src/integracoes/multbovinos.ts` e **precisam ser confirmadas** com o modelo de importação.
3. **Finalizar compra** exige nº SAP e todas as GTAs desembarcadas. O relatório (PDF e Excel)
   sai como **Prévia** até lá. O Gestor pode reabrir.


## Login e usuários

Sem configurar a nuvem, o app roda em **modo de teste** (sem login, perfil trocado no topo).
Para ligar o login:

1. Crie o projeto no Supabase e rode `0001`, `0002`, `0003`, `0004` e `0005` de `supabase/migrations/` no SQL Editor.
2. **Authentication → Sign In / Providers**: desligue "Allow new users to sign up".
3. Crie o primeiro usuário em **Authentication → Users** e rode no SQL Editor:
   `select tornar_administrador('email', 'Nome');`
4. Publique a função: `supabase functions deploy usuarios`.
5. Copie `app/.env.example` para `app/.env.local` e preencha a URL e a chave "anon".

**Gestor** e **administrador** criam pessoas, mudam o cargo e definem a senha (menu **Usuários**); só um administrador altera outro. A pessoa entra com
a senha provisória e escolhe a dela. Tudo vai para o log. Depois do primeiro acesso o app abre
sem internet; um bloqueio só chega ao aparelho quando ele volta a ter conexão.

Os lançamentos são gravados no aparelho e trocados com a nuvem (`app/src/dados/sincronizacao.ts`):
a cada 30 segundos, ao gravar e quando a internet volta. O topo do app mostra o que falta enviar.

## Plataforma de venda

Outro site, com link próprio, em `app/venda/` (trava, lotes, embarques e caixa). Usa o mesmo
código, a mesma base e o mesmo login do app de compra; só Gestor e Financeiro entram.

- Em teste: `npm run dev` e abra http://localhost:5173/venda/
- Publicar: `npm run build:venda`, saída em `app/dist-venda` (projeto separado no Cloudflare Pages).
- Visual: formato do SAP Fiori (tema Horizon, Apache 2.0) com as cores do Multbovinos, nos dois apps (`src/tema.css`; o que é só de um está em `src/compra.css` e `venda/src/venda.css`).
- Ligação entre os dois: `VITE_URL_VENDA` (no app de compra) e `VITE_URL_COMPRA` (na plataforma).
- Compra finalizada entra sozinha em "Compras a travar" (`dominio/venda/plataforma.ts`).
- Multbovinos: hoje pelo Excel do Gerador de Relatórios (`integracoes/multbovinos-lotes.ts`).

## Instalar no iPhone

Hospedagem: **Cloudflare Pages**, ligada a este repositório.

- Diretório raiz: `app` · comando: `npm run build` · saída: `dist`
- Antes de passar o link, ligue o **Cloudflare Access** no endereço de produção e libere só
  os e-mails da equipe. O app ainda não tem login próprio e leva as premissas de custo e margem.


Depois de publicado, abra o endereço no **Safari** →
botão Compartilhar → **Adicionar à Tela de Início**.

## Premissas adotadas (confirmar)

1. Custo total real = animais + SENAR + comissão + frete + outros custos (na 1044, frete = R$ 5.278,29).
2. SENAR 0,20% sobre o valor dos animais, por linha, é **custo nosso** e entra no custo total real.
3. Arrobas = peso vivo × RC da linha ÷ 15.
4. Média Valor Negociado = valor total ÷ total de @ (dá R$ 476,36; o AgriX mostrava R$ 476,38).
5. Comissão: valor total, R$ por cabeça ou % do valor dos animais; paga por nós ao corretor
   (dados bancários do corretor na aba Comissionado).
10. Vencimentos das parcelas contam a partir da data de embarque.
11. BPs, dados bancários e condições de pagamento chegam por planilha
    exportada do SAP (CSV), até haver integração.
6. ID usual gerado pelo app na pesagem de origem (sequência sugerida, editável).
7. Nº do pedido SAP: 10 dígitos começando com 45.
8. Layout do Multbovinos não é copiado; o app cobre o processo antes da entrada no Multbovinos.
9. 4 usuários; o app substitui o AgriX nessas etapas.
12. Entrada na fazenda = embarque + 7 dias; abate = entrada + dias na fazenda (igual à calculadora).
13. Aparte estimado pelo peso de chegada (origem − quebra); animal sem pesagem usa o peso médio da linha.
14. Um contrato de boi gordo da B3 = 330 @.
15. Venda: a trava sugerida é 80% da produção; a noventena conta da Data Identificação SISBOV.
16. Venda: pedido que veio da planilha não é contado de novo quando a compra também está no app.
