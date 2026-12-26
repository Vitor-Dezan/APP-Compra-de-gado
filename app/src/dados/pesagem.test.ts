import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { criarOportunidade, novoItem } from './oportunidades';
import {
  animaisDaOportunidade,
  concluirPesagem,
  corrigirAnimal,
  excluirAnimal,
  itensAjustados,
  registrarAnimais,
} from './pesagem';
import { previstoXPesado, resumoPesagem } from '../dominio/compra/pesagem';
import type { Usuario } from '../dominio/compra/tipos';
import { validarLinhasContraPesagem } from '../dominio/compra/validacoes';

const u: Usuario = { id: 'bal', nome: 'Balanceiro', email: '', perfis: ['balanceiro'], ativo: true };

async function preparar(nome: string) {
  const db = new BancoLocal(nome);
  const op = await criarOportunidade(db, u, {
    controle: 'T', fornecedorBP: '114', fazendaId: 'Verde', responsavelTecnicoId: 'rt-2', tipoCompra: 'normal',
    itens: [{ ...novoItem(0.5), quantidade: 150, valorArrobaNegociado: 330 }],
  });
  return { db, op };
}

describe('mapa de pesagem offline', () => {
  it('pesa 200 animais um a um sem internet, sem perder registro, pendentes de sincronizar', async () => {
    const { db, op } = await preparar('pesagem-200');
    for (let k = 0; k < 200; k++)
      await registrarAnimais(db, u, op.id, [{ idUsual: String(1000 + k), categoriaGTA: 'M13-24', pesoVivoKg: 280 + (k % 40), carga: 1 + Math.floor(k / 40) }]);
    const animais = await animaisDaOportunidade(db, op.id);
    expect(animais).toHaveLength(200);
    expect(animais[0].idUsual).toBe('1000');
    expect(animais.at(-1)?.idUsual).toBe('1199');
    expect(animais.every((a) => a.pesadoPor === 'bal' && a.pesadoEm)).toBe(true);
    expect(await db.animais.where('sincronizado').equals(0).count()).toBe(200);
    expect(await db.mapas.count()).toBe(1); // um mapa por oportunidade
    expect((await db.oportunidades.get(op.id))?.status).toBe('em_pesagem');
    // pesou mais que o previsto (150): o resumo mostra, não bloqueia
    const r = resumoPesagem(op, animais);
    expect([r.cabecas, r.previstas, r.porCarga.length]).toEqual([200, 150, 5]);
    db.close();
  });

  it('correção e exclusão ficam no log; excluído sai dos totais', async () => {
    const { db, op } = await preparar('pesagem-log');
    const [a, b] = await registrarAnimais(db, u, op.id, [
      { idUsual: '1', categoriaGTA: 'M13-24', pesoVivoKg: 310, carga: 1 },
      { idUsual: '2', categoriaGTA: 'M13-24', pesoVivoKg: 3200, carga: 1 },
    ]);
    await corrigirAnimal(db, u, b.id, { pesoVivoKg: 320 });
    await excluirAnimal(db, u, a.id);
    const log = await db.auditoria.where('entidade').equals('animal').toArray();
    expect(log.map((r) => [r.acao, r.campo, r.valorAnterior, r.valorNovo])).toEqual(
      expect.arrayContaining([
        ['alterar', 'pesoVivoKg', 3200, 320],
        ['excluir', undefined, { idUsual: '1', pesoVivoKg: 310 }, undefined],
      ]),
    );
    const animais = await animaisDaOportunidade(db, op.id);
    expect(animais).toHaveLength(2); // continua gravado
    expect(resumoPesagem(op, animais).cabecas).toBe(1);
    db.close();
  });

  it('concluir pesagem e ajustar linhas: soma das linhas = pesados', async () => {
    const { db, op } = await preparar('pesagem-ajuste');
    await registrarAnimais(db, u, op.id, [
      { idUsual: '1', categoriaGTA: 'M13-24', pesoVivoKg: 300, carga: 1 },
      { idUsual: '2', categoriaGTA: 'M13-24', pesoVivoKg: 320, carga: 2 },
      { idUsual: '3', categoriaGTA: 'F05-12', pesoVivoKg: 250, carga: 2 },
    ]);
    const animais = await animaisDaOportunidade(db, op.id);
    // antes de concluir, a linha prevista (150) continua
    expect(validarLinhasContraPesagem((await db.oportunidades.get(op.id))!.itens, animais)).not.toEqual([]);
    const itens = itensAjustados(op, animais);
    expect(itens.reduce((s, i) => s + i.quantidade, 0)).toBe(3);
    expect(validarLinhasContraPesagem(itens, animais)).toEqual([]);
    // concluir ajusta as linhas sozinho e marca "Linhas ajustadas"
    await concluirPesagem(db, u, op.id);
    const salva = (await db.oportunidades.get(op.id))!;
    expect(salva.status).toBe('linhas_ajustadas');
    expect(salva.itens.reduce((s, i) => s + i.quantidade, 0)).toBe(3);
    expect(validarLinhasContraPesagem(salva.itens, animais)).toEqual([]);
    // era de outro sexo, que não estava na oportunidade: entra sem preço para o comprador informar
    for (const i of salva.itens) expect(i.valorArrobaNegociado).toBe(i.categoriaGTA === 'F05-12' ? undefined : 330);
    // excluir um animal depois de concluída reajusta as linhas
    await excluirAnimal(db, u, animais[2].id);
    expect((await db.oportunidades.get(op.id))!.itens.reduce((s, i) => s + i.quantidade, 0)).toBe(2);
    // pesar de novo reabre o mapa
    await registrarAnimais(db, u, op.id, [{ idUsual: '4', categoriaGTA: 'M13-24', pesoVivoKg: 310, carga: 2 }]);
    expect((await db.oportunidades.get(op.id))?.status).toBe('em_pesagem');
    expect((await db.mapas.toArray())[0].concluidoEm).toBeUndefined();
    db.close();
  });

  it('passou da quantidade prevista: só as linhas daquela categoria seguem o mapa', async () => {
    const db = new BancoLocal('pesagem-excesso');
    const op = await criarOportunidade(db, u, {
      controle: 'T', fornecedorBP: '114', fazendaId: 'Verde', responsavelTecnicoId: 'rt-2', tipoCompra: 'normal',
      itens: [
        { ...novoItem(0.5), categoriaGTA: 'M13-24', quantidade: 2, valorArrobaNegociado: 330 },
        { ...novoItem(0.5), categoriaGTA: 'F05-12', quantidade: 10, valorArrobaNegociado: 300 },
      ],
    });
    await registrarAnimais(db, u, op.id, [
      { idUsual: '1', categoriaGTA: 'M13-24', pesoVivoKg: 300, carga: 1 },
      { idUsual: '2', categoriaGTA: 'M13-24', pesoVivoKg: 310, carga: 1 },
    ]);
    // ainda dentro do previsto: nada muda
    expect((await db.oportunidades.get(op.id))!.itens.map((i) => i.quantidade)).toEqual([2, 10]);
    await registrarAnimais(db, u, op.id, [{ idUsual: '3', categoriaGTA: 'M13-24', pesoVivoKg: 320, carga: 2 }]);
    const itens = (await db.oportunidades.get(op.id))!.itens;
    expect(itens.map((i) => [i.categoriaGTA, i.carga, i.quantidade, i.valorArrobaNegociado])).toEqual([
      ['M13-24', 1, 2, 330],
      ['M13-24', 2, 1, 330],
      ['F05-12', undefined, 10, 300], // fêmeas continuam previstas
    ]);
    expect(itens[0].id).toBe(op.itens[0].id); // mesma linha, auditada
    // a quantidade criada na oportunidade continua guardada
    const salva = (await db.oportunidades.get(op.id))!;
    expect(salva.previstoPorCategoria).toEqual({ 'M13-24': 2, 'F05-12': 10 });
    const pxp = previstoXPesado(salva, await animaisDaOportunidade(db, op.id));
    expect([pxp.pesado, pxp.previsto]).toEqual([3, 12]);
    const log = await db.auditoria.where('entidade').equals('item').toArray();
    expect(log.some((r) => r.acao === 'criar')).toBe(true);
    db.close();
  });
});
