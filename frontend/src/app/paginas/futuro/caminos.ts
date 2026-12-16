// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
/** Presentación de los caminos de «Mi futuro»: colores, etiquetas y formatos. */

import { TipoCamino } from '../../nucleo/futuro.service';

/** Cada camino tiene su color en el Sankey y en su banner; «otro destino», el ámbar. */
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

function euros(n: number): string {
  return `${Math.round(n).toLocaleString('es-ES')} €`;
}

/** «Salario medio: 43.594 €, 12.769 € más que el de tu puesto actual» */
export function textoSalario(salario: number | null, actual: number | null): string {
  if (salario === null) return 'Sin datos del salario medio';
  const texto = `Salario medio: ${euros(salario)}`;
  if (actual === null) return texto;
  const d = Math.round(salario) - Math.round(actual);
  if (!d) return `${texto}, como el de tu puesto actual`;
  return `${texto}, ${euros(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que el de tu puesto actual`;
}

/** Móvil: «31.200 € al año, 3.400 € más» (cabe en una línea junto a «Es tu destino») */
export function textoSalarioCorto(salario: number | null, actual: number | null): string {
  if (salario === null) return 'Sin datos del salario';
  const texto = `${euros(salario)} al año`;
  const d = actual === null ? 0 : Math.round(salario) - Math.round(actual);
  return d ? `${texto}, ${euros(Math.abs(d))} ${d > 0 ? 'más' : 'menos'}` : texto;
}

/** Hoja del camino en el móvil: «+5.700 € más que ahora» bajo el salario */
export function diferenciaSalario(salario: number | null, actual: number | null): string {
  if (salario === null || actual === null) return 'al año, de media';
  const d = Math.round(salario) - Math.round(actual);
  if (!d) return 'como ahora';
  return `${d > 0 ? '+' : '−'}${euros(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que ahora`;
}

export { euros };

/** «Hoy · nov 2026» */
export function hoyEtiqueta(fecha: Date): string {
  const mes = fecha.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
  return `Hoy · ${mes} ${fecha.getFullYear()}`;
}
