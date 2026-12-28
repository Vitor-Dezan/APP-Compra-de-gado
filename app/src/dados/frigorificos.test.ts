import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { linhasCSV } from '../dominio/compra/importar-cadastros';
import { lerFrigorificos, rotuloFrigorifico } from '../dominio/venda/frigorificos';
import type { Usuario } from '../dominio/compra/tipos';
import type { Lote } from '../dominio/venda/plataforma';
import { BancoLocal } from './banco-local';
import { importarFrigorificos, tirarFrigorifico } from './venda';

const u: Usuario = { id: 'u', nome: 'U', email: 'u@x', perfis: ['financeiro'], ativo: true };
const aba = (...linhas: (string | number | null)[][]) => [{ nome: 'A', linhas }];

describe('ler a planilha de frigoríficos', () => {
  it('acha o cabeçalho depois do título, tira zeros do BP e completa o CNPJ', () => {
    const r = lerFrigorificos(aba(['Relatório SAP'], [], ['Parceiro de negócios', 'Nome 1', 'CNPJ', 'Cidade', 'Região'], ['0000002001', 'Frigo  Um', 1234567000199, 'Naviraí', 'ms'], [2002, 'Frigo Dois', '12', null, null], [null, null, null, null, null]));
    expect(r.registros).toEqual([{ numeroBP: '2001', nome: 'FRIGO UM', cpfCnpj: '01234567000199', municipio: 'Naviraí', uf: 'MS' }, { numeroBP: '2002', nome: 'FRIGO DOIS' }]);
    expect(r.erros).toEqual([expect.stringContaining('Linha 5')]);
  });
  it('"Cliente" vale como número ou como nome', () => {
    expect(lerFrigorificos(aba(['Cliente', 'Nome 1'], ['10', 'A FRIGO'])).registros[0]).toEqual({ numeroBP: '10', nome: 'A FRIGO' });
    expect(lerFrigorificos(aba(['Cliente', 'BP'], ['A FRIGO', '10'])).registros[0]).toEqual({ numeroBP: '10', nome: 'A FRIGO' });
  });
  it('com a coluna Tipo, fornecedor fica de fora; repetido e BP com letra avisam', () => {
    const r = lerFrigorificos([{ nome: 'x', linhas: linhasCSV('\uFEFFNº BP;Nome;Tipo\r\n1;A;Fornecedor\r\n2;B;Cliente\r\n2;C;Cliente\r\nX9;D;Cliente\r\n3;E;Fornecedor/Frigorífico') }]);
    expect(r.registros.map((x) => x.numeroBP)).toEqual(['2', '3']);
    expect(r.outrosTipos).toBe(1);
    expect(r.erros).toHaveLength(2);
  });
  it('sem as colunas, explica', () => expect(() => lerFrigorificos(aba(['a', 'b'], ['1', 'x']))).toThrow('Nº BP'));
  it('mostra a cidade quando o nome não diz', () => {
    expect(rotuloFrigorifico({ numeroBP: '1', nome: 'FRIGO', municipio: 'Naviraí', uf: 'MS' })).toBe('1 – FRIGO · Naviraí/MS');
    expect(rotuloFrigorifico({ numeroBP: '1', nome: 'FRIGO NAVIRAI', municipio: 'Naviraí' })).toBe('1 – FRIGO NAVIRAI');
  });
});

describe('gravar os frigoríficos', () => {
  it('soma o tipo sem perder o banco, e o nome novo chega nos lotes, até no embarcado', async () => {
    const db = new BancoLocal('frig-1');
    const banco = { banco: 'B', agencia: '1', conta: '2', titular: 'T', cpfCnpjTitular: '' };
    await db.parceiros.put({ numeroBP: '10', nome: 'VELHO', tipos: ['fornecedor'], banco, origem: 'sap', atualizadoEm: '' });
    await db.lotes.bulkAdd([{ id: 'a', nome: 'L1', frigorifico: 'VELHO', frigorificoBP: '10', embarcadoEm: '2026-12-01' }, { id: 'b', nome: 'L2', frigorifico: 'VELHO' }] as unknown as Lote[]);
    expect(await importarFrigorificos(db, u, [{ numeroBP: '10', nome: 'NOVO', municipio: 'Naviraí', uf: 'MS' }, { numeroBP: '11', nome: 'OUTRO' }])).toEqual({ novos: 1, atualizados: 1 });
    expect(await db.parceiros.get('10')).toMatchObject({ nome: 'NOVO', uf: 'MS', banco, tipos: ['fornecedor', 'frigorifico'] });
    expect((await db.lotes.toArray()).map((l) => l.frigorifico)).toEqual(['NOVO · Naviraí/MS', 'VELHO']);
    await expect(tirarFrigorifico(db, u, '10')).rejects.toThrow('L1');
    await tirarFrigorifico(db, u, '11');
    expect((await db.parceiros.get('11'))!.tipos).toEqual([]);
    await expect(importarFrigorificos(db, { ...u, perfis: ['recepcao'] }, [])).rejects.toThrow('Financeiro');
  });
});
