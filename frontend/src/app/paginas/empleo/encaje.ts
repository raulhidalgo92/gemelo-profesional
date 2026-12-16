// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { haceCuanto } from '../gemelo/panel';

/** Fecha ISO (AAAA-MM-DD) como fecha local: «new Date(iso)» la tomaría en UTC */
export function fechaLocal(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

/** «hoy», «ayer», «hace 3 días»… (null si la fuente no da fecha) */
export function publicada(iso: string | null, ahora = new Date()): string | null {
  return iso ? haceCuanto(fechaLocal(iso), ahora) : null;
}

/** Cada empresa con su color, siempre el mismo */
export function tono(empresa: string): number {
  return empresa.charCodeAt(0) % 4;
}

/** El titular del encaje en la página de una oferta */
export function tituloEncaje(cubiertas: number, total: number): string {
  const faltan = total - cubiertas;
  if (faltan <= 0) return 'Tienes todo lo que pide';
  if (faltan === 1) return 'Solo te falta una competencia';
  return `Te faltan ${faltan} competencias`;
}

/** Móvil: la frase bajo la cifra del encaje (prototipo móvil) */
export function fraseEncaje(faltan: number, cursos: number): string {
  if (faltan <= 0) return 'Tienes todo lo que pide.';
  if (faltan === 1)
    return cursos ? 'Te falta una, y hay un curso gratuito para ella.' : 'Te falta una.';
  return cursos ? `Te faltan ${faltan}: hay cursos gratuitos para ellas.` : `Te faltan ${faltan}.`;
}

/** Lo que dice el acceso a Formación desde una oferta */
export function textoCursos(cursos: number, faltan: number): string {
  if (!faltan) return 'Ya tienes lo que pide';
  if (!cursos) return 'Sin cursos del SEPE para lo que falta';
  return cursos === 1 ? '1 curso gratuito' : `${cursos} cursos gratuitos`;
}
