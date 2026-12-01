// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { Experiencia } from './gemelo.service';

/** Sentido del camino: los tres propuestos y cualquier otro puesto que elija el usuario. */
export type TipoCamino = 'crecer' | 'giro' | 'nuevo' | 'otro';

export interface CompetenciaCubierta {
  titulo: string;
  /** Competencia del usuario que la cubre (explica el encaje) */
  por: string;
}

export interface CursoCamino {
  codigo: string;
  denominacion: string;
  horas: number | null;
  /** Competencias que faltan y que este curso cubre */
  cubre: string[];
}

export interface Camino {
  tipo: TipoCamino;
  ocupacion_uri: string;
  titulo: string;
  /** Porcentaje de competencias esenciales del puesto que ya se cubren */
  encaje: number;
  competencias_total: number;
  tiene: CompetenciaCubierta[];
  faltan: string[];
  /** Especialidades del SEPE, de la que más competencias cubre a la que menos */
  cursos: CursoCamino[];
  horas_formacion: number;
  /** Los cursos cubren todas las competencias que faltan */
  formacion_completa: boolean;
  salario: number | null;
  ofertas: number;
  por_que: string;
}

export interface Puesto {
  ocupacion_uri: string;
  titulo: string;
  /** Competencias esenciales del puesto que ya se cubren */
  cubiertas: number;
  competencias_total: number;
}

export interface Futuro {
  /** Últimas experiencias, de la más antigua a la actual (vacío: todavía sin CV) */
  experiencias: Experiencia[];
  caminos: Camino[];
  /** Otros puestos con buen encaje, para empezar a buscar «otro destino» */
  sugerencias: Puesto[];
  salario_actual: number | null;
  destino_uri: string | null;
  /** El destino elegido cuando no es uno de los caminos propuestos */
  otro_destino: Camino | null;
}

/** «Mi futuro»: trayectoria, caminos y destino profesional. */
@Injectable({ providedIn: 'root' })
export class FuturoService {
  private readonly http = inject(HttpClient);

  futuro(): Observable<Futuro> {
    return this.http.get<Futuro>('/api/futuro');
  }

  /** Cualquier puesto de ESCO por su nombre, con su encaje. */
  buscarPuestos(q: string): Observable<Puesto[]> {
    return this.http.get<Puesto[]>('/api/futuro/puestos', { params: { q } });
  }

  /** El camino completo hasta un puesto concreto. */
  camino(ocupacionUri: string): Observable<Camino> {
    return this.http.get<Camino>('/api/futuro/caminos', { params: { ocupacion: ocupacionUri } });
  }

  elegirDestino(ocupacionUri: string): Observable<void> {
    return this.http.put<void>('/api/futuro/destino', { ocupacion_uri: ocupacionUri });
  }
}
