// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { hoyEtiqueta, textoSalario } from './caminos';

describe('presentación de los caminos', () => {
  it('compara el salario con el del puesto actual', () => {
    expect(textoSalario(43594, 30825)).toBe(
      'Salario medio: 43.594 €, 12.769 € más que el de tu puesto actual',
    );
    expect(textoSalario(28000, 30825)).toContain('2825 € menos que el de tu puesto actual');
    expect(textoSalario(30825, 30825)).toContain('como el de tu puesto actual');
    expect(textoSalario(43594, null)).toBe('Salario medio: 43.594 €');
    expect(textoSalario(null, 30825)).toBe('Sin datos del salario medio');
  });

  it('marca hoy con el mes y el año', () => {
    expect(hoyEtiqueta(new Date(2026, 10, 25))).toBe('Hoy · nov 2026');
  });
});
