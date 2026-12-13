# Prompt para o Claude Code — App de Compra de Gado (Oportunidade → Pesagem → Negociação → GTA → Desembarque)

> **Como usar:** crie uma pasta para o projeto, salve este arquivo nela como `CLAUDE.md` (ou cole como primeira mensagem no Claude Code) e coloque na subpasta `referencia/`:
> 1. `formacao-preco-2027.html` — o HTML da calculadora "Formação de Preço 2027";
> 2. `homologacao-agrix-etapa1.pdf` — o documento "Homologação AgriX — o que já foi testado" (Etapa 1), com as telas e as correções;
> 3. `relatorio-processamento-multbovinos.pdf` — exemplo do "Relatório de Processamento de Animais" do Multbovinos;
> 4. (se tiver) modelo de importação do Multbovinos, exemplo de pedido do SAP e exportação dos BPs do SAP.

---

## 1. Contexto

Sou da **Pecuária Jotabasso** (Agropastoril Jotabasso / Sementes Jotabasso). Compramos gado de reposição para as fazendas **Verde** (código SAP `FAZVMXC012` — Fazenda Verde Máximo), **Serrinha** e **Jotabasso (JB)**. O animal passa por recria/confinamento e vai para abate.

Sistemas envolvidos hoje:

- **Calculadora "Formação de Preço 2027"** (`referencia/formacao-preco-2027.html`): calcula o **valor máximo por @** que mantém a meta de margem, por fazenda × raça × sexo × @ de compra.
- **AgriX:** homologamos as telas de compra (oportunidade, mapa de pesagem, negociação, GTA, desembarque). O documento `referencia/homologacao-agrix-etapa1.pdf` descreve **como o processo deve funcionar**, o que sobra em cada tela, o que falta e os erros encontrados. **Use esse documento como especificação do processo.** Não copie as telas do AgriX: construa a versão limpa que o documento pede.
- **SAP:** cadastro de parceiros (**BP**: fornecedor, corretor, transportador), dados bancários, condições de pagamento e o **pedido de compra** (número no formato `45000xxxxx`, que aparece como "Documento" na entrada de animais).
- **Multbovinos** (https://jotabasso.multbovinos.com): indicadores zootécnicos **por indivíduo** e entrada de animais (tipo de entrada COMPRA, integração com o ERP). Usamos **apenas a Entrada de Gado Individual**, não a "Entrada de Gado Geral".
- **SISBOV:** colocado só na chegada à fazenda. Na compra e na pesagem de origem o animal não tem SISBOV.

**Problema que o app precisa resolver:** no Multbovinos o peso de recepção hoje é a **média do lote** repetida em todos os animais (ex.: 264,58 kg), então a quebra individual sai distorcida (−46%, +37%). O mapa de pesagem individual na origem resolve isso.

## 2. Fluxo do processo (ordem real, conforme a homologação)

```
1. Oportunidade de compra (cotação + itens aproximados)
2. Mapa de pesagem no app (pesa animal a animal; pode passar do previsto)
3. Volta na oportunidade: ajusta as linhas por carga (soma = animais pesados), recalcula, marca "Compra Negociada"
4. Negociação de compra (geral, transportadora, dados financeiros, comissionado, GTAs, resumo, anexos)
5. GTA de compra (vincula direto na negociação, sem aprovação)
6. Pedido de compra no SAP (com SENAR 0,20% por linha)
7. Desembarque na fazenda pelo app (vivos / mortos / faltantes por categoria da GTA; lote de recepção)
8. Entrada individual no Multbovinos + relatório de fechamento
```

## 3. Regras gerais de interface (valem para todas as telas)

Estas regras vêm das reclamações da homologação. Siga em todas as telas.

- **Listagens em linhas (tabela), 10 linhas por página**, com paginação, contador de registros, busca rápida (documento, ID usual, nº de registro, nome), filtros avançados, escolha de colunas e exportação. **Não** usar navegação de registro em registro (primeiro/anterior/próximo).
- **Data, hora e usuário são gravados automaticamente** pelo sistema. Não existem campos para o usuário digitar "data da pesagem", "hora inicial/final", "data da negociação", "horário do desembarque" ou "colaborador".
- **Campo de cadastro mostra só a descrição** (ex.: "30 DIAS", "TED", "FAZENDA VERDE MAXIMO"). O código fica interno. Para parceiros, mostrar "Nº BP – Nome" (ex.: "1113 – FERNANDO VITOR ROCHA").
- **Nada obrigatório que a operação não usa.** Na dúvida, o campo não existe. Campos que só servem a um tipo de compra (ex.: **boitel**) aparecem só quando aquele tipo é escolhido.
- Tudo que já foi informado numa etapa **vem preenchido** na seguinte (oportunidade → negociação → GTA → desembarque), sem redigitar.
- Interface em português do Brasil, números `1.234,56`, datas `dd/mm/aaaa`, moeda R$.

## 4. Módulos

### 4.1 Oportunidade de compra (web)

**Cabeçalho**
- Nº da oportunidade (automático), **Controle** (identificação livre da oportunidade; substitui o antigo campo "Contato").
- Fornecedor (BP SAP), Fazenda de destino (a fazenda **é** o destino; não existe "filial destino", "filial origem" nem "endereço destino").
- Corretor (BP SAP, opcional), **Transportador (BP SAP)**, igual ao corretor.
- Responsável técnico (é também o colaborador responsável; não existe campo "colaborador" separado).
- Condição de pagamento e forma de pagamento (vindas do SAP, mostrando só a descrição).
- Tipo da compra (normal / boitel).
- **Compra Negociada** (Sim/Não): "Sim" se a oportunidade virou negociação, "Não" se não virou. Substitui o antigo "Compra Travada".
- Anexos, **inclusive Excel** (hoje o AgriX não aceita).

**Itens (linhas)**: categoria da GTA (sexo + idade, ex.: `MACHOS 13-24`, `FEMEAS 05-12`), raça (ex.: COMPOSTO, ABERDEEN ANGUS), qualidade do animal, quantidade, **RC (%)** (rendimento usado na compra, ex.: 50%), valor da @ de referência, **valor da @ negociado**.
- A oportunidade nasce com **uma linha** e a quantidade aproximada.
- Ligação com a calculadora: para cada linha, mostrar o **valor máximo R$/@** calculado pelo motor da Formação de Preço (fazenda + raça + sexo + @ média) e a margem com o valor negociado. A categoria da calculadora (Macho Nelore, Macho Composto, Angus Macho, Angus, Fêmea) sai de raça × sexo da categoria da GTA.

**Indicadores (cards)**
- **Peso Médio Arrobas** (antigo "Média Peso Médio Líquido (Arrobas)"). Não duplicar com "Média Pond. Peso Líq. (@)", que deve sumir.
- **Média Valor Negociado** = Valor total dos animais ÷ total de @.
- **Valor Total da Arroba** (novo) = **Custo total real da compra ÷ total de @**.
- Exemplo real, oportunidade 1044: 150 cabeças, 1.658,40 @, valor dos animais R$ 789.996,84 (R$ 5.266,65/animal), custo total real R$ 826.875,13 → Valor Total da Arroba **R$ 498,60**. A Média Valor Negociado aparece como R$ 476,38 na tela; pela divisão dá R$ 476,36. Confirme comigo se a média é ponderada pelas linhas ou pelo total.

**Recalcular sempre**
- Se o valor da @ for informado **depois** do mapa de pesagem, ou **alterado** depois dele, tudo recalcula (o AgriX não fazia isso).
- Depois da pesagem e **antes de aprovar**, o usuário ajusta as linhas conforme as **cargas**. A soma das linhas tem que ser igual ao número de animais pesados no mapa, e nenhuma linha/carga aceita mais animais do que os pesados.

**SENAR**
- Calcular o **SENAR de 0,20%** em **cada linha**, porque o pedido no SAP precisa desse valor linha a linha.

**Campos que NÃO devem existir** (removidos na homologação): rota, endereço destino, colaborador, hora da pesagem, filial destino, filial/origem, data de agendamento da pesagem, hora da oportunidade, validade da oportunidade, previsão de entrega inicial/final, data da oportunidade (é automática), custo sanitário, custo brinco, ICMS frete, ICMS compra, contrato de comissão, média ponderada peso líquido (@).

### 4.2 Mapa de pesagem (app mobile, offline)

Uso no curral, no celular/tablet, **sem internet**, com sincronização depois.
- Abre a partir de uma oportunidade. Data, hora e usuário automáticos.
- Para cada animal: **ID usual** (sequência sugerida, editável), **categoria** (**mantém a última escolhida**; só troca quando o operador mudar), **peso vivo (kg)**, nº da carga/carreta, observação. SISBOV vazio.
- Pode pesar **mais animais do que o previsto** nos itens da oportunidade.
- O RC vem da oportunidade; não pedir no app.
- Totais na tela: cabeças pesadas × previstas, peso médio, **Total de Arrobas** (antigo "Peso Líquido (Arrobas)"), cabeças por carga e por categoria. **Não mostrar** "Peso Total (Arrobas)" nem "Peso Líquido (kg)".
- Validações: ID duplicado, peso fora da faixa (alerta se > ±25% da média ou fora de 100–700 kg), sexo do animal diferente do sexo da categoria.
- Entrada rápida (teclado numérico, Enter grava e passa ao próximo) e importação de arquivo da balança. Arquitetura pronta para ler a balança direto no futuro.
- Correções e exclusões ficam no log de auditoria.

**Regra de arrobas (conferida com os números da homologação; confirme comigo):**
`peso líquido (kg) = peso vivo × RC` e `Total de Arrobas = peso líquido ÷ 15`.
Exemplo do mapa: peso vivo 12.046 kg × 50% = 6.023 kg → **401,53 @**. Com RC 50% isso equivale a peso vivo ÷ 30, que é a mesma base da calculadora.

### 4.3 Negociação de compra (web)

Nasce da oportunidade com "Compra Negociada = Sim". Tela enxuta: **tudo o que já existe na oportunidade ou no SAP vem preenchido e travado.**

- **Cabeçalho:** status, nº da oportunidade, fornecedor, contato/controle. **Ocultar** identificador interno e endereço destino. **Não existe** "data da negociação" digitada.
- **Aba Geral** (fica): quantidade negociada, valor por animal, valor total da compra, data de embarque, **preço por @, quantidade de @ e peso médio inicial (vindos da oportunidade)**, observações. Campos de boitel (tabela de preço por boitel, quantidade de diárias, dias mínimos de confinamento, data limite de saída) aparecem **só se a compra for boitel**. **Remover:** descrição, idade dos animais, data de embarque prevista, média CEPEA, GMD projetado, protocolo sanitário e descrição, marca do parceiro, marca interna.
- **Aba Transportadora:** transportador vem da oportunidade. Ficam **valor do frete, frete por cabeça e frete por @** (calculados com os dados da oportunidade). **Remover:** frete bonificado, tipo de frete, rota, tipo de transporte, tipo de caminhão, bônus frete, endereço.
- **Aba Dados financeiros:** banco, agência, conta, titular, CPF/CNPJ, testemunhas 1 e 2 com CPF e código SAP **vêm do SAP, somente leitura**. Parcelas e vencimentos seguem a **condição de pagamento do SAP**. Fica editável: data de pagamento e observações.
- **Aba Comissionado:** corretor (BP) com banco, agência, conta, titular e CPF **vindos do SAP**. Mostrar **valor total da comissão** e **comissão por cabeça** (ex.: 1044 → R$ 31.600,00 total = R$ 210,67/cab). Campo a preencher: **data de pagamento da comissão**. Não existe contrato fixo de comissão com corretor.
- **Aba Lotes:** o lote de recepção **não** é definido aqui; ele é definido no desembarque (não obrigatório).
- **Aba GTAs:** lista as GTAs vinculadas mostrando o **número da GTA** (não o número de controle interno), quantidade desembarcada, mortos, faltando, excedentes e GTA de devolução.
- **Aba Resumo** e **Anexos**.

### 4.4 GTA de compra (web)

- Campos: fazenda (código + descrição unificados em um campo), fornecedor, endereço, UF, número da GTA, série, espécie (unificar código + descrição, ex.: BOVINO), meio de transporte, finalidade (ex.: Engorda), data de emissão, data de validade.
- **Remover:** fazenda do fornecedor, local de emissão, nº e chave da nota fiscal, custo unitário macho/fêmea, valor DARE, DARE unitário, número do caminhão, tipo de entrada, hora de emissão (automática).
- **Tabela de compra por categoria:** quantidade de machos e fêmeas por categoria de idade. **Validar o sexo:** numa categoria `FEMEAS 05-12` só aceita fêmeas, numa `MACHOS 13-24` só machos (o AgriX aceitava 50 machos numa categoria de fêmeas).
- **Sem etapa de aprovação:** ao salvar, a GTA já fica vinculada à negociação.

### 4.5 Pedido de compra SAP

- Gerar os dados do pedido **linha a linha** (categoria, quantidade, @, valor, **SENAR 0,20% por linha**) prontos para o SAP.
- Campo para o **nº do pedido SAP** (formato `45000xxxxx`), obrigatório para finalizar. Sem integração automática nesta versão, mas com o ponto de integração isolado (adaptador) para depois.

### 4.6 Desembarque (app mobile)

- Lista **só as GTAs com desembarque pendente** (o AgriX mostrava GTAs já desembarcadas).
- Data, hora, fazenda e usuário automáticos. **Remover** campos horário, confinamento e colaborador.
- Ao escolher a GTA, o app carrega **as categorias e quantidades cadastradas nela**. O operador lança **vivos, mortos e faltantes por categoria**, e o sistema valida `vivos + mortos + faltantes = quantidade da categoria na GTA`. Excedentes ficam registrados à parte.
- O campo categoria das condições do animal e dos sinistros mostra **só as categorias daquela GTA**.
- Tipo de destino (ex.: Curral), destino (ex.: RCP1-12) e **lote de recepção** (opcional) são definidos aqui.
- **Sem botão "encerrar":** ao importar/sincronizar o apontamento, o desembarque já fica encerrado e vinculado à GTA e à negociação.

### 4.7 Entrada individual no Multbovinos

- Gerar a entrada de animais **individual** (tipo COMPRA), com documento = nº do pedido SAP, data de entrada, sexo, raça, grau de sangue, ID usual, **peso individual da origem**, fornecedor (nome + CPF), lote/pasto.
- **Não inventar API:** fazer um adaptador de exportação (CSV/Excel) isolado, com o layout confirmado pelo modelo de importação em `referencia/`.
- Na chegada, a quebra passa a ser **animal a animal** (peso na fazenda × peso na origem).

### 4.8 Relatório de fechamento da compra (PDF e Excel)

- Cabeçalho: nº da oportunidade, controle, nº do pedido SAP, nº(s) da(s) GTA(s), fazenda, datas (oportunidade, pesagem, embarque, desembarque).
- Partes: fornecedor, corretor e transportador (Nº BP – nome).
- Condições: categorias, raças, RC, R$/@ negociado por linha, condição e forma de pagamento.
- Pesagem: cabeças, peso vivo total e médio, Total de Arrobas, Peso Médio Arrobas.
- Valores: valor dos animais, SENAR por linha e total, comissão (total e por cabeça), frete (total, por cabeça, por @) e nº de cargas, **custo total real**, **Média Valor Negociado** e **Valor Total da Arroba**.
- Cotação × realizado: valor máximo da calculadora × valor negociado, margem projetada com o peso real.
- Desembarque: vivos, mortos, faltantes e excedentes por categoria.
- Anexo: lista individual dos animais (ID, categoria, peso, @, carga) e resumo por carga.

## 5. Motor de cálculo da Formação de Preço

- Portar **exatamente** as funções `calcular`, `desempenhoDe`, `margemPadrao`, `custosDia` e o objeto `BASE_PADRAO` de `referencia/formacao-preco-2027.html` para TypeScript, com **testes** comparando com a calculadora atual.
- Resumo: `@ = peso vivo ÷ 30`; peso de chegada = peso × (1 − quebra da fazenda); desempenho pela faixa de @ de chegada; dias de recria = (peso alvo − peso chegada) ÷ GMD; valor máximo R$/@ = arredondar((receita − imposto − custo de produção − comissão − frete − meta de lucro) ÷ @); frete por @ = (km × R$/km/carreta ÷ cab. por carreta) ÷ @; arredondamento igual ao `ROUND` do Excel.
- Premissas editáveis só pelo Gestor, com histórico de versões.

## 6. Perfis e permissões

- **Originador/comprador:** oportunidade, ajuste das linhas, negociação.
- **Balanceiro/campo:** mapa de pesagem (app).
- **Fazenda/recepção:** desembarque (app).
- **Gestor:** aprova oportunidade com valor acima do máximo da calculadora; edita premissas; vê tudo.
- **Financeiro/administrativo:** GTA, nº do pedido SAP, relatórios.
- Log de auditoria em valores negociados, pesos, quantidades do desembarque e premissas.

## 7. Tecnologia e identidade visual

- Proposta padrão (pode sugerir outra justificando): **web + PWA** em React + TypeScript + Vite; **offline-first** (IndexedDB) no mapa de pesagem e no desembarque; Postgres (ex.: Supabase) com autenticação; PDF e Excel gerados no app; integrações SAP e Multbovinos como adaptadores isolados.
- Identidade Jotabasso: marrom `#3B2610`, caramelo `#84541B`, dourado `#E9B846`, creme `#FBF4E1`; Open Sans e IBM Plex Mono para números; logos embutidos no HTML da calculadora.

## 8. Status

`Oportunidade aberta → Em pesagem → Pesagem concluída → Linhas ajustadas → Compra Negociada (Sim) → Negociação aprovada → GTA vinculada → Pedido SAP informado → Desembarque concluído → Compra finalizada`
Ou `Compra Negociada = Não`, com motivo de reprovação.
Bloqueios: não aprovar com soma das linhas ≠ animais pesados; não finalizar sem nº SAP e sem desembarque concluído; relatório final só em "Compra finalizada" (antes disso, sai como prévia).

## 9. Ordem de construção

1. Modelo de dados + motor de cálculo com testes.
2. Oportunidade (web) com itens, indicadores, SENAR e recálculo.
3. Mapa de pesagem (app offline) + ajuste de linhas por carga.
4. Negociação (abas) + cadastros BP (importados do SAP por enquanto).
5. GTA de compra com validação de sexo × categoria.
6. Desembarque (app offline) por categoria da GTA.
7. Pedido SAP, relatório de fechamento e exportação para o Multbovinos.

A cada fase, mostre o que foi feito e como testar antes de seguir.

## 10. Critérios de aceite

- Para as mesmas entradas, o valor máximo R$/@ é idêntico ao da calculadora atual.
- Recriando a oportunidade 1044 (150 cab., 1.658,40 @, R$ 789.996,84, custo total R$ 826.875,13, comissão R$ 31.600,00), o app mostra Peso Médio Arrobas 11,056, Valor Total da Arroba R$ 498,60 e comissão de R$ 210,67/cab.
- Mapa: 12.046 kg com RC 50% → 401,53 @.
- Alterar o valor da @ antes ou depois da pesagem recalcula tudo.
- A GTA recusa machos numa categoria de fêmeas e vice-versa.
- O desembarque recusa salvar quando vivos + mortos + faltantes ≠ quantidade da GTA na categoria.
- Pesar 200 animais no celular sem internet e sincronizar sem perder registro.
- Nenhum campo da lista "remover" da homologação aparece no app.

## 11. Antes de programar, confirme comigo

Comece em modo de planejamento, leia `referencia/` e me pergunte o que faltar. Pontos em aberto:
1. **Composição do custo total real da compra** (na 1044: R$ 826.875,13 − R$ 789.996,84 = R$ 36.878,29; R$ 31.600,00 são comissão). O restante é frete? Outros custos?
2. O **SENAR (0,20%)** é descontado do fornecedor ou entra como custo nosso? Incide sobre o valor dos animais?
3. Confirma a regra das arrobas: peso vivo × RC ÷ 15, com RC por linha da oportunidade?
4. Como o app vai ler os **BPs, condições de pagamento e dados bancários do SAP** enquanto não houver integração (exportação periódica, planilha, API)?
5. Onde cadastrar **condições de pagamento** que ainda não existem no SAP?
6. Quem paga a comissão (nós ou o fornecedor)? Ela é sempre valor total/por cabeça ou às vezes R$/@?
7. Layout de importação do Multbovinos e quem gera o **ID usual** (nós antes do embarque ou a fazenda na recepção)?
8. Hospedagem (nuvem, Supabase, servidor da empresa), número de usuários e quem fica em cada perfil.
9. A balança exporta arquivo? Em qual formato?
10. Este app **substitui o AgriX** nessas etapas ou vai conviver com ele?
