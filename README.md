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
npm test          # 68 testes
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
4. Peso fora de 100–700 kg ou mais de 25% longe da média → alerta; Enter de novo grava.
   ID repetido é recusado. Toque num animal da lista para **corrigir** ou **excluir**
   (fica no log de auditoria; o excluído sai dos totais).
5. Totais: cabeças pesadas × previstas, peso médio, **Total de Arrobas**
   (peso vivo × RC da linha ÷ 15), Peso Médio Arrobas, e tabela por carga × categoria.
6. **Importar arquivo da balança** (CSV/TXT): só o peso, ID e peso, ou com cabeçalho
   ID; Peso; Categoria; Carga. O formato real da balança ainda precisa ser confirmado.
7. **Concluir pesagem** → na oportunidade, **Ajustar linhas pela pesagem** cria uma
   linha por categoria × carga com a quantidade pesada (raça, RC e R$/@ vêm das linhas
   atuais). O **peso médio de cada linha passa a ser o real** e valor, SENAR, @ e cards
   recalculam. Salvar com a soma batendo leva o status a **Linhas ajustadas**.
8. Tudo grava no aparelho (IndexedDB) e fica pendente de sincronizar até o Supabase
   ser ligado.

## Instalar no iPhone

Depois de publicado (ex.: Vercel ou Netlify, gratuito), abra o endereço no **Safari** →
botão Compartilhar → **Adicionar à Tela de Início**.

## Premissas adotadas (confirmar)

1. Custo total real = animais + SENAR + comissão + frete + outros custos (na 1044, frete = R$ 5.278,29).
2. SENAR 0,20% sobre o valor dos animais, por linha, é **custo nosso** e entra no custo total real.
3. Arrobas = peso vivo × RC da linha ÷ 15.
4. Média Valor Negociado = valor total ÷ total de @ (dá R$ 476,36; o AgriX mostrava R$ 476,38).
5. Comissão: valor total (ou R$/@, convertido pelo total de @).
6. ID usual gerado pelo app na pesagem de origem (sequência sugerida, editável).
7. Nº do pedido SAP: 10 dígitos começando com 45.
8. Layout do Multbovinos não é copiado; o app cobre o processo antes da entrada no Multbovinos.
9. 4 usuários; o app substitui o AgriX nessas etapas.
