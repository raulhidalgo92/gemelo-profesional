// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { catchError, forkJoin, map, Observable, of, timer } from 'rxjs';

/** Tiempo mínimo (ms) que se ven las siluetas de carga en todas las secciones */
export const MIN_ESQUELETO = 500;

/** La respuesta de una petición (null si falla), nunca antes de MIN_ESQUELETO: si los datos
 *  llegan al instante, las siluetas parpadearían en lugar de dar paso al contenido. */
export function conEsqueleto<T>(peticion: Observable<T>): Observable<T | null> {
  return forkJoin([peticion.pipe(catchError(() => of(null))), timer(MIN_ESQUELETO)]).pipe(
    map(([respuesta]) => respuesta),
  );
}
