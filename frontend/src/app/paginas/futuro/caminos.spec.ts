// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';

import { Camino } from '../../nucleo/futuro.service';
import { hoyEtiqueta, horasFormacion, nombreCurso, origenes, tresFilas } from './caminos';

describe('presentación de los caminos', () => {
  it('agrupa las competencias del puesto por la competencia tuya que las cubre', () => {
    const tiene = [
      { titulo: 'estados financieros', por: 'contabilidad' },
      { titulo: 'planificar presupuestos', por: 'gestionar presupuestos' },
      { titulo: 'técnicas de contabilidad', por: 'contabilidad' },
    ];
    expect(origenes(tiene)).toEqual([
      ['contabilidad', 2],
      ['gestionar presupuestos', 1],
    ]);
  });

  it('muestra como mucho tres filas y resume el resto', () => {
    expect(tresFilas([1, 2, 3])).toEqual({ filas: [1, 2, 3], resto: 0 });
    expect(tresFilas([1, 2, 3, 4, 5])).toEqual({ filas: [1, 2], resto: 3 });
  });

  it('pasa los cursos del SEPE a texto normal sin perder las siglas', () => {
    expect(nombreCurso('APLICACIÓN SPSS Y ANÁLISIS ESTADÍSTICO')).toBe(
      'Aplicación SPSS y análisis estadístico',
    );
    expect(nombreCurso('GESTIÓN DE PROYECTOS DE TIC')).toBe('Gestión de proyectos de TIC');
  });

  it('las horas de formación son un mínimo si los cursos no lo cubren todo', () => {
    const camino = { cursos: [{}], horas_formacion: 145 } as Camino;
    expect(horasFormacion({ ...camino, formacion_completa: true })).toBe('145 h');
    expect(horasFormacion({ ...camino, formacion_completa: false })).toBe('desde 145 h');
    expect(horasFormacion({ ...camino, cursos: [] })).toBe('—');
  });

  it('marca hoy con el mes y el año', () => {
    expect(hoyEtiqueta(new Date(2026, 10, 25))).toBe('Hoy · nov 2026');
  });
});
