// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

export type TipoPractica = 'oferta' | 'competencia' | 'formacion' | 'ingles';

/** Lo que sabe el usuario de una competencia o un curso (los dos círculos del gemelo) */
export type EstadoPractica = 'falta' | 'cv' | 'practicada' | 'demostrada';

export interface UltimaPractica {
  id: number;
  estado: 'en_curso' | 'terminada';
  respondidas: number;
  total: number;
  /** De 0 a 5, con la práctica terminada */
  nota: number | null;
  /** En inglés: nivel MCER estimado */
  nivel: string | null;
  demostrada: boolean;
  /** Fecha ISO */
  cuando: string;
}

export interface OpcionPractica {
  tipo: TipoPractica;
  referencia: string;
  titulo: string;
  detalle: string;
  empresa: string | null;
  horas: number | null;
  /** null en las ofertas */
  estado: EstadoPractica | null;
  ultima: UltimaPractica | null;
}

export interface OpcionesEntrenador {
  /** null: sin destino (solo se practica lo del CV) */
  destino: string | null;
  practicadas: number;
  demostradas: number;
  en_curso: number;
  ofertas: OpcionPractica[];
  competencias: OpcionPractica[];
  formaciones: OpcionPractica[];
}

export interface Turno {
  rol: 'entrenador' | 'usuario';
  texto: string;
  /** Pregunta (desde 0) que hace o responde; null en el cierre */
  n: number | null;
  /** «¿Qué me vas a preguntar?», antes de empezar */
  previo: boolean;
  voto: 'si' | 'no' | null;
  /** Respuesta dictada o hablada: «Transcrito de tu voz» */
  voz?: boolean;
  /** Nombre del documento que adjuntó a su respuesta */
  adjunto?: string | null;
}

export interface PreguntaValorada {
  pregunta: string;
  tema: string;
  /** STAR (situación, tarea, acción, resultado) o, en inglés, comprensión, gramática,
   *  vocabulario y fluidez */
  criterios: boolean[];
  puntuacion: number;
  consejo: string;
}

export interface ResultadoPractica {
  titular: string;
  detalle: string;
  /** Respondió a todas: solo entonces cuenta en el gemelo */
  completa: boolean;
  nota: number;
  nivel: string | null;
  demostradas: string[];
  nivel_al_gemelo: string | null;
  preguntas: PreguntaValorada[];
}

export interface Practica {
  id: number;
  tipo: TipoPractica;
  referencia: string;
  titulo: string;
  estado: 'en_curso' | 'terminada';
  respondidas: number;
  total: number;
  turnos: Turno[];
  resultado: ResultadoPractica | null;
}

/** Entrenador: qué practicar y la entrevista simulada. */
@Injectable({ providedIn: 'root' })
export class EntrenadorService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/entrenador';

  opciones(): Observable<OpcionesEntrenador> {
    return this.http.get<OpcionesEntrenador>(this.base);
  }

  /** Empieza: prepara las preguntas y devuelve la primera. `previa`: el usuario preguntó
   *  antes qué le van a preguntar; `texto`: escribió algo antes de empezar. */
  empezar(
    tipo: TipoPractica,
    referencia: string,
    previa = false,
    texto?: string,
  ): Observable<Practica> {
    return this.http.post<Practica>(`${this.base}/practicas`, {
      tipo,
      referencia,
      previa,
      texto: texto ?? null,
    });
  }

  practica(id: number): Observable<Practica> {
    return this.http.get<Practica>(`${this.base}/practicas/${id}`);
  }

  /** La respuesta y, a cambio, la siguiente pregunta (o el cierre). `desde`: edita su mensaje
   *  número `desde` y la conversación sigue desde ahí. */
  responder(id: number, texto: string, desde?: number, voz = false): Observable<Practica> {
    return this.http.post<Practica>(`${this.base}/practicas/${id}/respuestas`, {
      texto,
      desde: desde ?? null,
      voz,
    });
  }

  /** Una respuesta con un documento que la respalda (PDF, Word o texto). Del documento se
   *  guarda solo el texto, sin datos de contacto. */
  responderConAdjunto(
    id: number,
    texto: string,
    archivo: File,
    desde?: number,
  ): Observable<Practica> {
    const datos = new FormData();
    datos.append('archivo', archivo, archivo.name);
    datos.append('texto', texto);
    if (desde !== undefined) datos.append('desde', String(desde));
    return this.http.post<Practica>(`${this.base}/practicas/${id}/respuestas/adjunto`, datos);
  }

  /** Dirección de la conversación por voz de una práctica (WebSocket) */
  urlVivo(id: number): string {
    return `${this.base}/practicas/${id}/vivo`;
  }

  /** Lo dictado, en texto. El audio se procesa en el servidor y se descarta. */
  transcribir(id: number, audio: Blob): Observable<string> {
    const datos = new FormData();
    const extension = audio.type.includes('mp4')
      ? 'm4a'
      : audio.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    datos.append('audio', audio, `voz.${extension}`);
    return this.http
      .post<{ texto: string }>(`${this.base}/practicas/${id}/transcribir`, datos)
      .pipe(map((r) => r.texto));
  }

  /** Valora lo respondido (si no estaban todas, una valoración parcial que no cuenta) */
  terminar(id: number): Observable<Practica> {
    return this.http.post<Practica>(`${this.base}/practicas/${id}/terminar`, {});
  }

  votar(id: number, n: number, voto: 'si' | 'no' | null): Observable<void> {
    return this.http.put<void>(`${this.base}/practicas/${id}/turnos/${n}/voto`, { voto });
  }
}

/** «3,4» */
export const nota = (n: number): string => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/** «hoy», «ayer», «hace 4 días», «hace 2 semanas»… */
export function haceCuanto(iso: string, ahora = new Date()): string {
  const dia = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const dias = Math.round((dia(ahora) - dia(new Date(iso))) / 86_400_000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 7) return `hace ${dias} días`;
  if (dias < 14) return 'hace una semana';
  if (dias < 31) return `hace ${Math.floor(dias / 7)} semanas`;
  return dias < 60 ? 'hace un mes' : `hace ${Math.floor(dias / 30)} meses`;
}
