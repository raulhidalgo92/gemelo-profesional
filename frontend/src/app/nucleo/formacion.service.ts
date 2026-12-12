// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';

export interface CursoRuta {
  codigo: string;
  denominacion: string;
  horas: number | null;
  modalidad: string | null;
  /** Competencias que faltan y que enseña: por qué está en la ruta */
  cubre: string[];
  /** Competencias del destino antes y después de hacerlo, siguiendo la ruta en orden */
  antes: number;
  llegas: number;
  /** Ofertas abiertas del destino que piden algo de lo que enseña */
  ofertas: number;
  /** false: no cubre lo que pide el puesto en ESCO, pero sí lo que piden sus ofertas */
  en_ruta: boolean;
}

export interface Ruta {
  /** null: todavía sin destino */
  destino: string | null;
  cubiertas: number;
  total: number;
  cursos: CursoRuta[];
  /** Oferta de Empleo por la que se filtra (`?oferta=`): cuáles de los cursos pide */
  oferta?: { titulo: string; cursos: string[] } | null;
}

/** Buscador del catálogo de especialidades del SEPE: no tiene enlace directo a cada una */
export const CATALOGO_SEPE = 'https://sede.sepe.gob.es/FOET_CATALOGO_EEFF_SEDE/flows/main';

/** Formación: la ruta de cursos hacia el destino. */
@Injectable({ providedIn: 'root' })
export class FormacionService {
  private readonly http = inject(HttpClient);
  private cache?: Observable<Ruta>;

  /** La misma ruta para la lista y para la página de cada curso, pedida una vez por visita
   *  (`nueva`: se vuelve a calcular, por ejemplo al entrar de nuevo en la sección). */
  ruta(nueva = false, oferta = ''): Observable<Ruta> {
    if (nueva || !this.cache) {
      const params: Record<string, string> = oferta ? { oferta } : {};
      this.cache = this.http.get<Ruta>('/api/formacion/ruta', { params }).pipe(shareReplay(1));
    }
    return this.cache;
  }
}
