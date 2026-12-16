// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { CompetenciaCubierta } from './futuro.service';

export interface OfertaResumen {
  id: number;
  titulo: string;
  empresa: string | null;
  lugar: string | null;
  /** Fecha ISO (AAAA-MM-DD) */
  publicada_en: string | null;
  /** Competencias de la oferta que ya cubre el usuario */
  cubiertas: number;
  competencias_total: number;
}

export interface Ofertas {
  /** null: todavía sin destino */
  destino: string | null;
  /** Curso de Formación por el que se filtra: solo las ofertas que piden lo que enseña */
  curso?: string | null;
  total: number;
  provincias: string[];
  ofertas: OfertaResumen[];
}

/** Lo común a una oferta abierta y a una pegada: cuánto encaja, por qué y qué hacer */
export interface Encaje {
  cubiertas: number;
  competencias_total: number;
  tiene: CompetenciaCubierta[];
  faltan: string[];
  /** Cursos del SEPE que cubren lo que falta */
  cursos: number;
  parecidas: OfertaResumen[];
}

export interface OfertaDetalle extends Encaje, OfertaResumen {
  fuente: string;
  url: string | null;
  /** Retirada de la web de su fuente: ya no hay enlace que abrir */
  retirada: boolean;
  salario: string | null;
  jornada: string | null;
  contrato: string | null;
}

export interface OfertaPegada extends Encaje {
  /** Puesto que se deduce del texto (null: no se reconoce) */
  titulo: string | null;
}

/** Nombre de cada fuente de ofertas para mostrarlo */
export const FUENTES: Record<string, string> = {
  feina_activa: 'Feina Activa',
  ecyl: 'ECyL',
};

/** Empleo: ofertas abiertas para el destino y ofertas pegadas por el usuario. */
@Injectable({ providedIn: 'root' })
export class EmpleoService {
  private readonly http = inject(HttpClient);

  /** Resultado de la última oferta pegada: no se guarda en el servidor */
  readonly pegada = signal<OfertaPegada | null>(null);

  ofertas(provincia: string, desde = 0, curso = ''): Observable<Ofertas> {
    const params: Record<string, string | number> = { desde };
    if (provincia) params['provincia'] = provincia;
    if (curso) params['curso'] = curso;
    return this.http.get<Ofertas>('/api/empleo/ofertas', { params });
  }

  oferta(id: number): Observable<OfertaDetalle> {
    return this.http.get<OfertaDetalle>(`/api/empleo/ofertas/${id}`);
  }

  pegar(texto: string): Observable<OfertaPegada> {
    return this.http
      .post<OfertaPegada>('/api/empleo/pegada', { texto })
      .pipe(tap((o) => this.pegada.set(o)));
  }
}
