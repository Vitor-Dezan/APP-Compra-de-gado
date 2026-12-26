/**
 * Validações de negócio que vieram da homologação do AgriX.
 * Cada função devolve a lista de erros (vazia = ok) para a tela mostrar.
 */
import { animaisAtivos } from './calculos';
import type {
  AnimalPesado,
  CategoriaGTA,
  ItemOportunidade,
  LinhaDesembarque,
  LinhaGTA,
} from './tipos';

export interface ErroValidacao {
  /** `data-campo` do campo na tela, para o botão "Ir para o campo" */
  campo?: string;
  mensagem: string;
  /** aba da negociação onde o campo está */
  aba?: string;
  /** outra tela onde se resolve */
  rota?: string;
}

// ---------------------------------------------------------------- mapa de pesagem

export const PESO_MIN_KG = 100;
export const PESO_MAX_KG = 700;
export const DESVIO_MAX_MEDIA = 0.25;

export interface AlertaPesagem {
  tipo: 'id_duplicado' | 'peso_fora_faixa' | 'peso_fora_media' | 'sexo_diferente' | 'categoria_fora';
  mensagem: string;
  bloqueia: boolean;
}

/**
 * Valida um animal antes de gravar. ID duplicado bloqueia; peso fora da faixa
 * ou da média e sexo diferente da categoria só alertam (o operador confirma).
 */
export function validarAnimal(
  novo: { idUsual: string; pesoVivoKg: number; categoriaGTA: string; sexoObservado?: 'M' | 'F' },
  existentes: AnimalPesado[],
  categorias: CategoriaGTA[],
  ignorarId?: string,
  /** peso médio da categoria informado nas linhas da oportunidade (kg) */
  pesoReferenciaKg?: number,
): AlertaPesagem[] {
  const alertas: AlertaPesagem[] = [];
  const ativos = animaisAtivos(existentes).filter((a) => a.id !== ignorarId);
  const idUsual = novo.idUsual.trim();
  if (!idUsual) {
    alertas.push({ tipo: 'id_duplicado', mensagem: 'Informe o ID usual.', bloqueia: true });
  } else if (ativos.some((a) => a.idUsual.trim() === idUsual)) {
    alertas.push({ tipo: 'id_duplicado', mensagem: `O ID ${idUsual} já foi pesado.`, bloqueia: true });
  }
  if (!(novo.pesoVivoKg > 0)) {
    alertas.push({ tipo: 'peso_fora_faixa', mensagem: 'Informe o peso.', bloqueia: true });
  } else if (novo.pesoVivoKg < PESO_MIN_KG || novo.pesoVivoKg > PESO_MAX_KG) {
    alertas.push({
      tipo: 'peso_fora_faixa',
      mensagem: `Peso ${novo.pesoVivoKg} kg fora da faixa de ${PESO_MIN_KG} a ${PESO_MAX_KG} kg.`,
      bloqueia: false,
    });
  } else {
    // referência: peso médio da categoria na oportunidade; sem ele, a média dos
    // animais já pesados da MESMA categoria (machos não servem de base para fêmeas)
    const daCategoria = ativos.filter((a) => a.categoriaGTA === novo.categoriaGTA);
    const ref = pesoReferenciaKg && pesoReferenciaKg > 0
      ? { kg: pesoReferenciaKg, texto: 'do peso médio da categoria na oportunidade' }
      : daCategoria.length >= 5
        ? { kg: daCategoria.reduce((s, a) => s + a.pesoVivoKg, 0) / daCategoria.length, texto: 'da média da categoria' }
        : null;
    if (ref && Math.abs(novo.pesoVivoKg - ref.kg) > ref.kg * DESVIO_MAX_MEDIA) {
      alertas.push({
        tipo: 'peso_fora_media',
        mensagem: `Peso ${novo.pesoVivoKg} kg está mais de 25% longe ${ref.texto} (${ref.kg.toFixed(0)} kg).`,
        bloqueia: false,
      });
    }
  }
  const cat = categorias.find((c) => c.codigo === novo.categoriaGTA);
  if (!cat) {
    alertas.push({ tipo: 'sexo_diferente', mensagem: 'Escolha a categoria.', bloqueia: true });
  } else if (novo.sexoObservado && novo.sexoObservado !== cat.sexo) {
    alertas.push({
      tipo: 'sexo_diferente',
      mensagem: `Animal ${novo.sexoObservado === 'M' ? 'macho' : 'fêmea'} na categoria ${cat.descricao}.`,
      bloqueia: false,
    });
  }
  return alertas;
}

// ---------------------------------------------------------------- ajuste das linhas por carga

/**
 * Depois da pesagem e antes de aprovar: a soma das linhas tem que ser igual ao
 * número de animais pesados, e nenhuma linha (categoria/carga) pode ter mais
 * animais do que os pesados naquela categoria/carga.
 */
export function validarLinhasContraPesagem(
  itens: ItemOportunidade[],
  animais: AnimalPesado[],
): ErroValidacao[] {
  const erros: ErroValidacao[] = [];
  const ativos = animaisAtivos(animais);
  const somaLinhas = itens.reduce((s, i) => s + i.quantidade, 0);
  if (somaLinhas !== ativos.length) {
    erros.push({
      campo: 'itens',
      mensagem: `A soma das linhas (${somaLinhas}) tem que ser igual aos animais pesados (${ativos.length}).`,
    });
  }
  // agrupa por categoria+carga (linhas sem carga contam para a categoria toda)
  const grupos = new Map<string, number>();
  for (const i of itens) {
    const k = i.categoriaGTA + '|' + (i.carga ?? '*');
    grupos.set(k, (grupos.get(k) ?? 0) + i.quantidade);
  }
  for (const [k, qtd] of grupos) {
    const [cat, carga] = k.split('|');
    const pesados = ativos.filter(
      (a) => a.categoriaGTA === cat && (carga === '*' || a.carga === Number(carga)),
    ).length;
    if (qtd > pesados) {
      erros.push({
        campo: 'itens',
        mensagem:
          `${qtd} animais na categoria ${cat}` +
          (carga === '*' ? '' : `, carga ${carga}`) +
          `, mas só ${pesados} foram pesados.`,
      });
    }
  }
  return erros;
}

// ---------------------------------------------------------------- GTA

/** A categoria já traz o sexo: FEMEAS só aceita fêmeas e MACHOS só aceita machos. */
export function validarLinhasGTA(linhas: LinhaGTA[], categorias: CategoriaGTA[]): ErroValidacao[] {
  const erros: ErroValidacao[] = [];
  if (!linhas.length) erros.push({ campo: 'linhas', mensagem: 'Informe ao menos uma categoria.' });
  linhas.forEach((l, idx) => {
    const cat = categorias.find((c) => c.codigo === l.categoriaGTA);
    if (!cat) {
      erros.push({ campo: `linhas.${idx}`, mensagem: 'Categoria inválida.' });
      return;
    }
    if (l.machos < 0 || l.femeas < 0 || !Number.isInteger(l.machos) || !Number.isInteger(l.femeas)) {
      erros.push({ campo: `linhas.${idx}`, mensagem: 'Quantidades devem ser números inteiros.' });
    }
    if (cat.sexo === 'F' && l.machos > 0) {
      erros.push({
        campo: `linhas.${idx}.machos`,
        mensagem: `A categoria ${cat.descricao} só aceita fêmeas.`,
      });
    }
    if (cat.sexo === 'M' && l.femeas > 0) {
      erros.push({
        campo: `linhas.${idx}.femeas`,
        mensagem: `A categoria ${cat.descricao} só aceita machos.`,
      });
    }
    if (l.machos + l.femeas === 0) {
      erros.push({ campo: `linhas.${idx}`, mensagem: `Informe a quantidade de ${cat.descricao}.` });
    }
  });
  return erros;
}

export function quantidadeNaGTA(l: LinhaGTA): number {
  return l.machos + l.femeas;
}

// ---------------------------------------------------------------- desembarque

/** vivos + mortos + faltantes tem que ser igual à quantidade da categoria na GTA. */
export function validarDesembarque(
  linhas: LinhaDesembarque[],
  linhasGTA: LinhaGTA[],
  categorias: CategoriaGTA[],
): ErroValidacao[] {
  const erros: ErroValidacao[] = [];
  for (const g of linhasGTA) {
    const d = linhas.find((l) => l.categoriaGTA === g.categoriaGTA);
    const desc = categorias.find((c) => c.codigo === g.categoriaGTA)?.descricao ?? g.categoriaGTA;
    const esperado = quantidadeNaGTA(g);
    if (!d) {
      erros.push({ campo: g.categoriaGTA, mensagem: `Lance vivos, mortos e faltantes de ${desc}.` });
      continue;
    }
    if ([d.vivos, d.mortos, d.faltantes].some((n) => n < 0 || !Number.isInteger(n))) {
      erros.push({ campo: g.categoriaGTA, mensagem: `Quantidades de ${desc} devem ser inteiras.` });
      continue;
    }
    const soma = d.vivos + d.mortos + d.faltantes;
    if (soma !== esperado) {
      erros.push({
        campo: g.categoriaGTA,
        mensagem: `${desc}: vivos + mortos + faltantes = ${soma}, mas a GTA tem ${esperado}.`,
      });
    }
  }
  for (const d of linhas) {
    if (!linhasGTA.some((g) => g.categoriaGTA === d.categoriaGTA)) {
      erros.push({
        campo: d.categoriaGTA,
        mensagem: 'Categoria não existe nesta GTA. Registre como excedente.',
      });
    }
  }
  return erros;
}

// ---------------------------------------------------------------- pedido SAP

export function validarNumeroPedidoSAP(numero: string): ErroValidacao[] {
  return /^45\d{8}$/.test(numero.trim())
    ? []
    : [{ campo: 'numeroPedidoSAP', mensagem: 'O nº do pedido SAP tem 10 dígitos e começa com 45 (ex.: 4500099983).' }];
}
