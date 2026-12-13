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

## Como testar (Fase 1)

```bash
cd app
npm install
npm test          # 46 testes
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
- bloqueios de status (Gestor acima do máximo, finalizar só com nº SAP e desembarque).

## Instalar no iPhone

Depois de publicado (ex.: Vercel ou Netlify, gratuito), abra o endereço no **Safari** →
botão Compartilhar → **Adicionar à Tela de Início**.

## Premissas adotadas (confirmar)

1. Custo total real = animais + comissão + frete + outros custos (na 1044, frete = R$ 5.278,29).
2. SENAR 0,20% sobre o valor dos animais, por linha, retido do fornecedor (não entra no custo).
3. Arrobas = peso vivo × RC da linha ÷ 15.
4. Média Valor Negociado = valor total ÷ total de @ (dá R$ 476,36; o AgriX mostrava R$ 476,38).
5. Comissão: valor total (ou R$/@, convertido pelo total de @).
6. ID usual gerado na pesagem de origem.
7. Nº do pedido SAP: 10 dígitos começando com 45.
