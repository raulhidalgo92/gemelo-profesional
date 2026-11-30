// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
/** Presentación de los caminos de «Mi futuro»: colores, etiquetas y formatos. */

import { Camino, CompetenciaCubierta, TipoCamino } from '../../nucleo/futuro.service';

/** Cada camino tiene su color en el Sankey y en su tarjeta; «otro destino», el ámbar. */
export const COLOR: Record<TipoCamino, string> = {
  crecer: '#0ea5e9',
  giro: '#6d5ef7',
  nuevo: '#d946ef',
  otro: '#f59e0b',
};

export const ETIQUETA: Record<TipoCamino, string> = {
  crecer: 'Crecer en lo tuyo',
  giro: 'Un giro cercano',
  nuevo: 'Algo nuevo',
  otro: 'Tu elección',
};

/** Explicación de cada cifra de la tarjeta y de dónde sale. */
export const AYUDA = {
  encaje: 'Competencias esenciales del puesto (ESCO) que ya cubres con las tuyas.',
  salario:
    'Salario bruto anual medio del grupo ocupacional del puesto. ' +
    'Fuente: INE, Encuesta de Estructura Salarial 2022.',
  ofertas: 'Ofertas abiertas ahora para el mismo grupo ocupacional (Feina Activa y ECyL).',
  formacion: 'Horas de los cursos del SEPE que cubren las competencias que te faltan.',
} as const;

/** Competencias del usuario que cubren las del puesto, de la que más cubre a la que menos. */
export function origenes(tiene: CompetenciaCubierta[]): [string, number][] {
  const cuenta = new Map<string, number>();
  for (const c of tiene) cuenta.set(c.por, (cuenta.get(c.por) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Listas de como mucho tres filas: si hay más, la tercera resume el resto («y 2 más»). */
export function tresFilas<T>(lista: T[]): { filas: T[]; resto: number } {
  return lista.length <= 3
    ? { filas: lista, resto: 0 }
    : { filas: lista.slice(0, 2), resto: lista.length - 2 };
}

/** Siglas que el catálogo del SEPE escribe en mayúsculas y deben seguir así. */
const SIGLAS = new Set(['TIC', 'ERP', 'CRM', 'SAP', 'SQL', 'IVA', 'IRPF', 'NIIF', 'ISO', 'RGPD']);

/** El SEPE escribe las denominaciones en mayúsculas: se pasan a texto normal sin perder
 *  las siglas («APLICACIÓN SPSS Y ANÁLISIS» → «Aplicación SPSS y análisis»). */
export function nombreCurso(denominacion: string): string {
  const palabras = denominacion
    .trim()
    .split(/\s+/)
    .map((p) => {
      const limpia = p.replace(/[^\p{L}]/gu, '');
      const sinVocales = limpia.length > 1 && !/[AEIOUÁÉÍÓÚ]/.test(limpia);
      return SIGLAS.has(limpia) || sinVocales ? p : p.toLowerCase();
    });
  const texto = palabras.join(' ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function euros(n: number): string {
  return `${Math.round(n).toLocaleString('es-ES')} €`;
}

/** «188 h» o, si los cursos no cubren todo lo que falta, «desde 145 h». */
export function horasFormacion(c: Camino): string {
  if (!c.cursos.length) return '—';
  return `${c.formacion_completa ? '' : 'desde '}${c.horas_formacion} h`;
}

/** «Hoy · nov 2026» */
export function hoyEtiqueta(fecha: Date): string {
  const mes = fecha.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  return `Hoy · ${mes} ${fecha.getFullYear()}`;
}
