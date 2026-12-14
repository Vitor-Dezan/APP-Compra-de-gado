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
supabase/migrations/          esquema Postgres (Supabase) com perfis e auditoria
```

## Como testar

```bash
cd app
npm install
npm test          # 93 testes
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

1. Em **Calculadora**, o resultado mostra a **data prevista de abate** (hoje + dias na fazenda).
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
2. Abas **Geral, Transportadora, Dados financeiros, Comissionado, Lotes, GTAs, Resumo e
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

## Instalar no iPhone

Depois de publicado (ex.: Vercel ou Netlify, gratuito), abra o endereço no **Safari** →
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
