// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { alturasDestinos, tramos, X0, XH } from './geometria';

const experiencia = (puesto: string, inicio: number | null, fin: number | null) => ({
  puesto,
  sector: null,
  inicio,
  fin,
});

describe('geometría del Sankey', () => {
  it('sitúa la trayectoria a escala hasta «Hoy»', () => {
    const t = tramos(
      [
        experiencia('Auxiliar', 2018, 2020),
        experiencia('Contable', 2020, 2025),
        experiencia('Responsable', 2026, null),
      ],
      2026.8,
    );
    expect(t.map((x) => x.fechas)).toEqual(['2018 – 2020', '2020 – 2025', '2026 – hoy']);
    expect(t[0].x1).toBe(X0);
    expect(t[2].x2).toBe(XH);
    // La primera etiqueta arranca con la línea y la actual termina en «Hoy»
    expect(t.map((x) => x.alineacion)).toEqual(['inicio', 'centro', 'fin']);
    // La línea es continua, aunque haya un año entre dos puestos
    expect(t[0].x2).toBe(t[1].x1);
    expect(t[1].x2).toBe(t[2].x1);
  });

  it('no dibuja las experiencias sin año de inicio', () => {
    expect(tramos([experiencia('Sin fecha', null, 2020)], 2026)).toEqual([]);
  });

  it('reparte los destinos entre arriba y abajo', () => {
    expect(alturasDestinos(4)).toEqual([30, 94, 158, 222]);
    expect(alturasDestinos(1)).toEqual([125]);
  });
});
