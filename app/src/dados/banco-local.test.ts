import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BancoLocal } from './banco-local';
import { totaisMapa } from '../dominio/compra/calculos';

describe('banco local offline', () => {
  it('grava 200 animais pesados sem internet e lê todos de volta, pendentes de sincronizar', async () => {
    const db = new BancoLocal('teste-200');
    const animais = Array.from({ length: 200 }, (_, k) => ({
      id: crypto.randomUUID(),
      mapaId: 'mapa-1',
      idUsual: String(622776 + k),
      categoriaGTA: k % 3 ? 'M13-24' : 'F05-12',
      pesoVivoKg: 250 + (k % 50),
      carga: 1 + Math.floor(k / 40),
      pesadoEm: new Date().toISOString(),
      pesadoPor: 'balanceiro',
      sincronizado: 0 as const,
    }));
    for (const a of animais) await db.animais.add(a); // um a um, como no curral
    const lidos = await db.animais.where('mapaId').equals('mapa-1').toArray();
    expect(lidos).toHaveLength(200);
    expect(await db.animais.where('sincronizado').equals(0).count()).toBe(200);
    expect(totaisMapa(lidos, 0.5).porCarga.size).toBe(5);
    // índice composto impede achar duplicado rapidamente
    expect(await db.animais.where('[mapaId+idUsual]').equals(['mapa-1', '622800']).count()).toBe(1);
    db.close();
  });
});
