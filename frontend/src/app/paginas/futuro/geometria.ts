// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
/** Geometría del Sankey de «Mi futuro»: la trayectoria avanza en el tiempo hasta «Hoy» y
 *  ahí se abre en los caminos. Coordenadas en un lienzo de 1000 × 250. */

import { Experiencia } from '../../nucleo/gemelo.service';

export const ANCHO = 1000;
export const ALTO = 250;
/** Altura de la línea de vida */
export const Y = 125;
/** Inicio de la trayectoria, «Hoy» y los nodos de los destinos */
export const X0 = 30;
export const XH = 545;
export const XD = 800;
/** Primera y última altura de los destinos */
const DESTINO_ARRIBA = 30;
const DESTINO_ABAJO = 222;

/** Curva suave entre dos puntos, horizontal en los extremos. */
export function curva(x1: number, y1: number, x2: number, y2: number): string {
  const m = (x2 - x1) * 0.5;
  return `M${x1} ${y1} C ${x1 + m} ${y1}, ${x2 - m} ${y2}, ${x2} ${y2}`;
}

/** Longitud de la curva de `curva()`, para dibujarla a la misma velocidad que el resto. */
export function largoCurva(x1: number, y1: number, x2: number, y2: number, pasos = 40): number {
  const m = (x2 - x1) * 0.5;
  const punto = (t: number): [number, number] => {
    const u = 1 - t;
    // Bézier cúbica con puntos de control (x1 + m, y1) y (x2 - m, y2)
    const x = u ** 3 * x1 + 3 * u ** 2 * t * (x1 + m) + 3 * u * t ** 2 * (x2 - m) + t ** 3 * x2;
    const y = u ** 3 * y1 + 3 * u ** 2 * t * y1 + 3 * u * t ** 2 * y2 + t ** 3 * y2;
    return [x, y];
  };
  let largo = 0;
  let [xa, ya] = punto(0);
  for (let i = 1; i <= pasos; i++) {
    const [xb, yb] = punto(i / pasos);
    largo += Math.hypot(xb - xa, yb - ya);
    [xa, ya] = [xb, yb];
  }
  return largo;
}

/** Al cargar, la línea avanza a velocidad constante (unidades del lienzo por milisegundo):
 *  así la trayectoria y las ramas se leen como un único trazo. */
export const VELOCIDAD = 0.6;

/** Milisegundos que tarda la línea en llegar a la coordenada x de la trayectoria. */
export function llegaA(x: number): number {
  return Math.max(x - X0, 0) / VELOCIDAD;
}

/** Alturas de los destinos, repartidas entre arriba y abajo. */
export function alturasDestinos(cuantos: number): number[] {
  if (cuantos <= 1) return [Y];
  const paso = (DESTINO_ABAJO - DESTINO_ARRIBA) / (cuantos - 1);
  return Array.from({ length: cuantos }, (_, i) => DESTINO_ARRIBA + i * paso);
}

export interface Tramo {
  puesto: string;
  /** «2018 – 2020», «2026 – hoy» */
  fechas: string;
  x1: number;
  x2: number;
  actual: boolean;
  /** Posición de la etiqueta: centrada en el tramo salvo la primera y la actual */
  xEtiqueta: number;
  alineacion: 'inicio' | 'centro' | 'fin';
  arriba: boolean;
  /** Si hubo un tiempo sin trabajo antes de este puesto, desde dónde (se dibuja discontinuo) */
  hueco: number | null;
}

/** Tramos de la trayectoria a escala en el tiempo, desde el primer año hasta «Hoy».
 *  Las experiencias sin año de inicio no se pueden situar y no se dibujan. */
export function tramos(experiencias: Experiencia[], ahora: number): Tramo[] {
  const conFecha = experiencias.filter((e) => e.inicio !== null);
  if (!conFecha.length) return [];
  const desde = Math.min(...conFecha.map((e) => e.inicio!));
  const escala = (anio: number) => X0 + ((anio - desde) / Math.max(ahora - desde, 1)) * (XH - X0);
  let finAnterior: number | null = null;
  return conFecha.map((e, i) => {
    const actual = e.fin === null;
    const x1 = escala(e.inicio!);
    const x2 = actual ? XH : escala(Math.min(e.fin!, ahora));
    const hueco = finAnterior !== null && x1 - finAnterior > 1 ? finAnterior : null;
    finAnterior = x2;
    // La primera arranca con la línea; la actual termina antes de «Hoy» (suele ser corta)
    const alineacion = actual ? 'fin' : i === 0 ? 'inicio' : 'centro';
    const xEtiqueta = actual ? XH - 14 : i === 0 ? x1 - 4 : (x1 + x2) / 2;
    const fechas = actual ? `${e.inicio} – hoy` : `${e.inicio} – ${e.fin}`;
    return {
      puesto: e.puesto,
      fechas,
      x1,
      x2,
      actual,
      xEtiqueta,
      alineacion,
      arriba: i % 2 === 0,
      hueco,
    };
  });
}

/** Año con decimales: noviembre de 2026 → 2026,8. */
export function anioDecimal(fecha: Date): number {
  return fecha.getFullYear() + fecha.getMonth() / 12;
}

/** Porcentaje de una coordenada sobre el lienzo, para colocar etiquetas HTML encima. */
export function pct(valor: number, total: number): string {
  return `${(valor / total) * 100}%`;
}
