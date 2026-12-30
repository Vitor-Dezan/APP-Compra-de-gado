import { describe, expect, it } from 'vitest';
import { atualizar, ultimoXml, type Fechamento } from '../../../supabase/functions/b3/regras';

const crc = new Uint8Array(4);
/** zip de um arquivo só, comprimido como o da B3 */
async function zip(nome: string, dados: Uint8Array): Promise<Uint8Array> {
  const c = new Uint8Array(await new Response(new Blob([dados as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const n = new TextEncoder().encode(nome);
  const u16 = (x: number) => [x & 255, x >> 8], u32 = (x: number) => [x & 255, (x >> 8) & 255, (x >> 16) & 255, x >>> 24];
  const comum = [...u16(20), ...u16(0), ...u16(8), ...u32(0), ...crc, ...u32(c.length), ...u32(dados.length), ...u16(n.length), ...u16(0)];
  const local = [...u32(0x04034b50), ...comum, ...n, ...c];
  const central = [...u32(0x02014b50), ...u16(20), ...comum, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...n];
  return new Uint8Array([...local, ...central, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(1), ...u16(1), ...u32(central.length), ...u32(local.length), ...u16(0)]);
}
const linha = (papel: string, dia: string, ajuste: number) => `<PricRpt><TradDt>\n<Dt>${dia}</Dt></TradDt><SctyId><TckrSymb>${papel}</TckrSymb></SctyId><LastPric Ccy="BRL">${ajuste - 1}</LastPric><AdjstdQt Ccy="BRL">${ajuste}</AdjstdQt><AdjstdQtStin>F</AdjstdQtStin></PricRpt>`;
const arquivo = async (dia: string, ajuste: number) => zip('a.zip', await zip('b.xml', new TextEncoder().encode(linha('BGIF27', dia, ajuste) + linha('BGIG27', '2020-01-01', 1) + linha('DOLF27', dia, 5))));

describe('fechamento da B3 pela nuvem', () => {
  const rodar = async (agora: string, tem: string[], semPregao: string[] = []) => {
    const pedidos: string[] = [], gravou: Fechamento[] = [];
    const dias = await atualizar({
      gravar: async (f) => { gravou.push(...f); return { desde: '2026-12-22', tem }; },
      baixar: async (nome) => { const d = `20${nome.slice(4, 6)}-${nome.slice(6, 8)}-${nome.slice(8, 10)}`; pedidos.push(d); return semPregao.includes(d) ? new Uint8Array(22) : arquivo(d, 409); },
    }, new Date(agora));
    return { dias, pedidos, gravou };
  };
  it('às 19h busca o dia, confere o anterior e pula fim de semana e feriado', async () => {
    // 22h30 em UTC = 19h30 em Brasília, quarta-feira
    const r = await rodar('2026-12-30T22:30:00Z', ['2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29'], ['2026-12-24', '2026-12-25']);
    expect(r.pedidos).toEqual(['2026-12-30', '2026-12-29', '2026-12-25', '2026-12-24']);
    expect(r.dias).toEqual(['2026-12-30', '2026-12-29']);
    expect(r.gravou[0]).toEqual({ data: '2026-12-30', contratos: { BGIF27: { ultimo: 408, ajuste: 409 } } });
  });
  it('antes das 19h não busca o dia; depois da meia-noite em UTC ainda é o mesmo dia', async () => {
    expect((await rodar('2026-12-30T21:00:00Z', [])).pedidos[0]).toBe('2026-12-29');
    expect((await rodar('2026-12-31T01:30:00Z', [])).pedidos[0]).toBe('2026-12-30');
  });
  it('arquivo vazio não quebra', async () => expect(await ultimoXml(new Uint8Array(22))).toBe(''));
});
