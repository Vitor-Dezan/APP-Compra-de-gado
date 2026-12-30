/**
 * Modelo de dados do processo de compra de gado.
 * Oportunidade → Mapa de pesagem → Negociação → GTA → Pedido SAP → Desembarque.
 *
 * Regras gerais (homologação AgriX):
 *  - data, hora e usuário são gravados pelo sistema (campos `criadoEm`, `criadoPor`...);
 *    não existem campos para o usuário digitar essas informações;
 *  - cadastros guardam o código internamente e mostram só a descrição;
 *  - campos removidos na homologação simplesmente não existem aqui.
 */

export type Id = string;
/** data/hora ISO 8601 gravada pelo sistema */
export type DataHora = string;
/** data ISO (aaaa-mm-dd) */
export type Data = string;

export type Sexo = 'M' | 'F';

export type Perfil = 'originador' | 'balanceiro' | 'recepcao' | 'gestor' | 'financeiro' | 'gestor_fazenda' | 'administrativo_fazenda';

export interface Usuario {
  id: Id;
  nome: string;
  email: string;
  perfis: Perfil[];
  /** o que muda do padrão do cargo, por aba (ver dominio/acessos) */
  acessos?: Partial<Record<string, 0 | 1 | 2>>;
  ativo: boolean;
  /** cria, altera e bloqueia usuários */
  administrador?: boolean;
  /** está com senha provisória */
  trocarSenha?: boolean;
}

/** Carimbo automático de criação/alteração */
export interface Carimbo {
  criadoEm: DataHora;
  criadoPor: Id;
  alteradoEm?: DataHora;
  alteradoPor?: Id;
}

// ---------------------------------------------------------------- cadastros (vindos do SAP)

export type TipoParceiro = 'fornecedor' | 'corretor' | 'transportador' | 'frigorifico';

export interface DadosBancarios {
  banco: string;
  agencia: string;
  conta: string;
  titular: string;
  cpfCnpjTitular: string;
}

export interface Testemunha {
  nome: string;
  cpf: string;
  /** código da testemunha no SAP */
  codigoSAP?: string;
}

/** Parceiro de negócio do SAP. Mostrado como "Nº BP – Nome". */
export interface ParceiroBP {
  /** número do BP no SAP, ex.: "1113" */
  numeroBP: string;
  nome: string;
  cpfCnpj?: string;
  tipos: TipoParceiro[];
  endereco?: string;
  municipio?: string;
  uf?: string;
  banco?: DadosBancarios;
  testemunha1?: Testemunha;
  testemunha2?: Testemunha;
  /** origem do cadastro: importado do SAP ou criado no app aguardando o SAP */
  origem: 'sap' | 'pendente_sap';
  atualizadoEm: DataHora;
}

export interface CondicaoPagamento {
  codigo: string;
  /** ex.: "30 DIAS" */
  descricao: string;
  /** dias de cada parcela a partir da data base, ex.: [30] ou [30, 60, 90] */
  parcelasDias: number[];
  origem: 'sap' | 'pendente_sap';
}

export interface FormaPagamento {
  codigo: string;
  /** ex.: "TED" */
  descricao: string;
}

export interface Fazenda {
  /** id usado na calculadora: Verde | Serrinha | JB */
  id: 'Verde' | 'Serrinha' | 'JB';
  /** código SAP, ex.: FAZVMXC012 */
  codigoSAP: string;
  /** ex.: "FAZENDA VERDE MAXIMO" */
  descricao: string;
  uf: string;
}

/** Categoria da GTA: sexo + faixa de idade, ex.: "MACHOS 13-24", "FEMEAS 05-12" */
export interface CategoriaGTA {
  codigo: string;
  descricao: string;
  sexo: Sexo;
  idadeMinMeses: number;
  idadeMaxMeses: number | null;
}

/** Raça como aparece no SAP/Multbovinos, ex.: COMPOSTO, ABERDEEN ANGUS, NELORE */
export interface Raca {
  codigo: string;
  descricao: string;
  /** raça usada na calculadora de preço */
  racaCalculadora: 'Nelore' | 'Cruzado' | 'Angus';
}

export interface ResponsavelTecnico {
  id: Id;
  nome: string;
}

// ---------------------------------------------------------------- cotação (calculadora)

/**
 * Cálculo da Formação de Preço salvo: é o "previsto". A oportunidade criada a
 * partir dele traz o "realizado" (valores negociados e peso real).
 */
export interface Cotacao extends Carimbo {
  id: Id;
  /** de quem é o gado; o nº BP fica vazio enquanto o fornecedor não tem cadastro */
  fornecedorNome?: string;
  fornecedorBP?: string;
  fazendaId: Fazenda['id'];
  /** raça e sexo no conceito da calculadora */
  raca: 'Nelore' | 'Cruzado' | 'Angus';
  sexo: 'Macho inteiro' | 'Macho castrado' | 'Fêmea';
  /** categoria da calculadora, ex.: "Macho Nelore" */
  categoria: string;
  /** categoria da GTA que a linha da oportunidade vai usar */
  categoriaGTA: string;
  quantidade?: number;
  /** @ de compra (peso vivo ÷ 30) */
  arroba: number;
  precoB3: number;
  comissaoPorArroba: number;
  distanciaKm: number;
  cabecasPorCarreta?: number;
  /** data do embarque: a entrada é 7 dias depois */
  dataCompra: Data;
  // resultado
  valorMaximo: number;
  valorPorCabeca: number;
  margemMeta: number;
  dias: number;
  arrobaAbate: number;
  fretePorArroba: number;
  dataAbatePrevista: Data;
  /** oportunidade criada com esta cotação */
  oportunidadeId?: Id;
}

// ---------------------------------------------------------------- oportunidade

export type TipoCompra = 'normal' | 'boitel';

export type StatusCompra =
  | 'oportunidade_aberta'
  | 'em_pesagem'
  | 'pesagem_concluida'
  | 'linhas_ajustadas'
  | 'compra_negociada'
  | 'negociacao_aprovada'
  | 'gta_vinculada'
  | 'pedido_sap_informado'
  | 'desembarque_concluido'
  | 'compra_finalizada'
  | 'nao_negociada';

export type QualidadeAnimal = 'Excelente' | 'Boa' | 'Regular' | 'Ruim';

export interface ItemOportunidade {
  id: Id;
  categoriaGTA: string; // código da CategoriaGTA
  raca: string; // código da Raca
  /** só para machos: castrado muda a categoria da calculadora (Angus castrado = "Angus") */
  castrado?: boolean;
  qualidade?: QualidadeAnimal;
  quantidade: number;
  /** nº da carga/carreta a que a linha se refere (ajuste pós-pesagem) */
  carga?: number;
  /** rendimento usado na compra (fração, ex.: 0,50) */
  rc: number;
  /** peso vivo médio estimado antes da pesagem (kg) */
  pesoMedioEstimadoKg?: number;
  valorArrobaReferencia?: number;
  valorArrobaNegociado?: number;
}

/** como a comissão é informada: valor total, R$ por cabeça ou % do valor dos animais */
export type TipoComissao ='total' | 'cabeca' | 'arroba' | 'percentual';

export interface Oportunidade extends Carimbo {
  id: Id;
  /** nº automático, ex.: 1044 */
  numero: number;
  /** campo antigo, fora das telas */
  controle?: string;
  fornecedorBP: string;
  fazendaId: Fazenda['id'];
  corretorBP?: string;
  transportadorBP?: string;
  responsavelTecnicoId: Id;
  condicaoPagamento?: string;
  formaPagamento?: string;
  tipoCompra: TipoCompra;
  /** Sim = virou negociação; Não = não virou (com motivo) */
  compraNegociada: boolean | null;
  motivoReprovacao?: string;
  /**
   * Quantidade criada na oportunidade, por categoria da GTA, guardada no início
   * da pesagem (as linhas depois seguem o mapa; este número não muda).
   */
  previstoPorCategoria?: Record<string, number>;
  /** como a comissão foi informada (padrão: valor total) */
  comissaoTipo?: TipoComissao;
  /** comissão total do corretor (R$). Ver também comissaoPorArroba. */
  comissaoTotal?: number;
  /** comissão em R$ por cabeça (comissaoTipo = 'cabeca') */
  comissaoPorCabeca?: number;
  /** comissão em fração do valor dos animais, ex.: 0,02 = 2% (comissaoTipo = 'percentual') */
  comissaoPercentual?: number;
  /** comissão em R$/@ (comissaoTipo = 'arroba'; é como vem da calculadora) */
  comissaoPorArroba?: number;
  /** frete total (R$) */
  freteTotal?: number;
  /** outros custos da compra que entram no custo total real (R$) */
  outrosCustos?: number;
  /** dados usados para estimar o frete antes de fechar */
  distanciaKm?: number;
  /** preço da @ na B3 usado na cotação (para o valor máximo da calculadora) */
  precoB3?: number;
  status: StatusCompra;
  itens: ItemOportunidade[];
  anexos: Anexo[];
  /** cotação da calculadora que originou a oportunidade (previsto × realizado) */
  cotacaoId?: Id;
  /** todas, quando a oportunidade juntou várias categorias do mesmo produtor */
  cotacaoIds?: Id[];
  /** nº do pedido de compra no SAP (45000xxxxx); obrigatório para finalizar */
  numeroPedidoSAP?: string;
  /** IDs usuais que não entraram na fazenda (mortos/faltantes), fora da exportação ao Multbovinos */
  idsNaoRecebidos?: string[];
  finalizadaEm?: DataHora;
  finalizadaPor?: Id;
  /** Gestor aprovou pagar acima do valor máximo da calculadora */
  aprovacaoGestor?: {
    em: DataHora;
    por: Id;
    /** R$/@ negociado aprovado por linha; se subir depois, precisa aprovar de novo */
    valores: Record<Id, number>;
  };
}

export interface Anexo {
  id: Id;
  nome: string;
  tipoMime: string;
  tamanho: number;
  /** caminho no storage */
  caminho: string;
  enviadoEm: DataHora;
  enviadoPor: Id;
}

// ---------------------------------------------------------------- mapa de pesagem (app offline)

export interface AnimalPesado {
  id: Id;
  mapaId: Id;
  /** ID usual (sequência sugerida, editável) */
  idUsual: string;
  categoriaGTA: string;
  /** sexo visto no curral; vazio = o da categoria */
  sexo?: Sexo;
  pesoVivoKg: number;
  carga: number;
  observacao?: string;
  /** de onde veio o peso: digitado ou importado do arquivo da balança */
  origemPeso?: 'digitado' | 'balanca_arquivo' | 'balanca_direta';
  /** gravados pelo app */
  pesadoEm: DataHora;
  pesadoPor: Id;
  excluido?: boolean;
}

export interface MapaPesagem extends Carimbo {
  id: Id;
  oportunidadeId: Id;
  concluidoEm?: DataHora;
}

// ---------------------------------------------------------------- negociação

export interface Parcela {
  numero: number;
  vencimento: Data;
  valor: number;
}

/** Carreta do embarque: quantos animais de cada categoria vão nela. */
export interface Carreta {
  id: Id;
  numero: number;
  /** opcional */
  placa?: string;
  /** opcional */
  motorista?: string;
  linhas: { categoriaGTA: string; quantidade: number }[];
}

export interface ParametrosAparte {
  /** padrão da fazenda: 150 animais por baia */
  cabecasPorBaia: number;
  /** diferença entre a média do lote pesado e a do leve que justifica separar: 30 kg */
  diferencaKg: number;
  /** quantidade total de apartes escolhida pelo usuário; vazio = automático */
  quantidadeLotes?: number;
}

export interface DadosBoitel {
  tabelaPrecoBoitel?: string;
  quantidadeDiarias?: number;
  diasMinimosConfinamento?: number;
  dataLimiteSaida?: Data;
}

/**
 * Negociação: nasce da oportunidade com "Compra Negociada = Sim". Tudo o que
 * já existe na oportunidade (quantidades, @, valores, partes, condição de
 * pagamento) ou no SAP (dados bancários, testemunhas) é lido de lá, travado;
 * aqui ficam só os campos próprios da negociação.
 */
export interface Negociacao extends Carimbo {
  id: Id;
  oportunidadeId: Id;
  /** nº da oportunidade de origem (para listar sem abrir a oportunidade) */
  numeroOportunidade: number;
  dataEmbarque?: Data;
  observacoes?: string;
  /** só quando a compra é boitel */
  boitel?: DadosBoitel;
  observacoesTransportadora?: string;
  dataPagamento?: Data;
  observacoesFinanceiro?: string;
  /** parcelas pela condição de pagamento do SAP (recalculadas ao salvar) */
  parcelas: Parcela[];
  /** animais por carreta (distribuição do embarque) */
  carretas?: Carreta[];
  /** parâmetros da estimativa de aparte e preços da B3 por mês de abate ("2027-08") */
  aparte?: ParametrosAparte;
  precosB3?: Record<string, number>;
  dataPagamentoComissao?: Data;
  aprovadaEm?: DataHora;
  aprovadaPor?: Id;
  anexos: Anexo[];
}

// ---------------------------------------------------------------- GTA

export interface LinhaGTA {
  categoriaGTA: string;
  machos: number;
  femeas: number;
}

export interface GTA extends Carimbo {
  id: Id;
  negociacaoId: Id;
  fazendaId: Fazenda['id'];
  fornecedorBP: string;
  endereco?: string;
  uf: string;
  numeroGTA: string;
  serie: string;
  especie: 'BOVINO' | 'BUBALINO';
  meioTransporte: 'Rodoviário' | 'A pé' | 'Ferroviário' | 'Fluvial';
  finalidade: 'Engorda' | 'Recria' | 'Reprodução' | 'Abate';
  dataEmissao: Data;
  dataValidade: Data;
  linhas: LinhaGTA[];
  /** GTA de devolução vinculada, se houver */
  gtaDevolucao?: string;
}

// ---------------------------------------------------------------- pedido SAP

export interface LinhaPedidoSAP {
  categoriaGTA: string;
  raca: string;
  quantidade: number;
  arrobas: number;
  valorArroba: number;
  valor: number;
  senar: number;
}

// ---------------------------------------------------------------- desembarque (app offline)

export interface LinhaDesembarque {
  categoriaGTA: string;
  vivos: number;
  mortos: number;
  faltantes: number;
}

export interface OcorrenciaDesembarque {
  categoriaGTA: string;
  tipo: 'condicao' | 'sinistro';
  descricao: string;
  quantidade: number;
}

export interface Desembarque extends Carimbo {
  id: Id;
  gtaId: Id;
  fazendaId: Fazenda['id'];
  tipoDestino: 'Curral' | 'Pasto' | 'Confinamento';
  destino: string;
  loteRecepcao?: string;
  linhas: LinhaDesembarque[];
  excedentes: { categoriaGTA: string; quantidade: number }[];
  ocorrencias: OcorrenciaDesembarque[];
  /** IDs usuais dos mortos e faltantes desta GTA, fora da entrada no Multbovinos */
  idsNaoRecebidos?: string[];
}

/** Onde o gado é recebido na fazenda: baia, curral ou pasto, e os lotes de recepção. */
export interface LocalRecepcao {
  id: Id;
  fazendaId: Fazenda['id'];
  uso: 'destino' | 'lote';
  /** ex.: RCP1-12 */
  nome: string;
  /** só para destino */
  tipoDestino?: Desembarque['tipoDestino'];
  /** cabeças */
  capacidade?: number;
  /** fora de uso: não aparece mais para escolher */
  inativo?: boolean;
}

// ---------------------------------------------------------------- auditoria

export interface RegistroAuditoria {
  id: Id;
  entidade: 'oportunidade' | 'item' | 'animal' | 'negociacao' | 'gta' | 'desembarque' | 'premissas' | 'cotacao';
  entidadeId: Id;
  acao: 'criar' | 'alterar' | 'excluir';
  campo?: string;
  valorAnterior?: unknown;
  valorNovo?: unknown;
  em: DataHora;
  por: Id;
}
