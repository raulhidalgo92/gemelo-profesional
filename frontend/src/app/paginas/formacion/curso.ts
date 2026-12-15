// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  ArrowRight,
  Briefcase,
  ChevronRight,
  ExternalLink,
  GraduationCap,
  LucideAngularModule,
  Mic,
} from 'lucide-angular';

import { mayuscula } from '../../nucleo/texto';
import { EsqueletoAccesos, EsqueletoFilas } from '../../nucleo/ui/esqueletos';
import { conEsqueleto } from '../../nucleo/esqueleto';
import { CATALOGO_SEPE, CursoRuta, FormacionService } from '../../nucleo/formacion.service';
import { datosCurso, FilaCurso } from './fila-curso';

/** Estado de cada tramo del banner: ya la tienes, la ganas con los cursos anteriores de la
 *  ruta, la ganas con este, o aún falta */
type Tramo = 'si' | 'antes' | 'nuevo' | '';

/** Página de un curso: cuánto te acerca y qué puedes hacer. Como la de una oferta. */
@Component({
  selector: 'app-curso',
  imports: [EsqueletoAccesos, EsqueletoFilas, FilaCurso, LucideAngularModule, RouterLink],
  templateUrl: './curso.html',
  styleUrls: ['../empleo/oferta.css', './curso.css'],
  host: { '(document:keydown.escape)': 'volver()' },
})
export class CursoPagina {
  private readonly router = inject(Router);

  /** Parámetro de la ruta */
  readonly codigo = input.required<string>();

  protected readonly iconos = {
    ArrowRight,
    Briefcase,
    ChevronRight,
    ExternalLink,
    GraduationCap,
    Mic,
  };
  protected readonly mayuscula = mayuscula;
  protected readonly catalogo = CATALOGO_SEPE;

  /** undefined: cargando · null: error */
  protected readonly ruta = toSignal(conEsqueleto(inject(FormacionService).ruta()), {
    initialValue: undefined,
  });

  /** La ruta no se ha podido cargar (error de red o del servidor) */
  protected readonly fallo = computed(() => this.ruta() === null);

  /** undefined: cargando · null: el curso no está en tu ruta (o no se ha podido calcular) */
  protected readonly curso = computed<CursoRuta | null | undefined>(() => {
    const r = this.ruta();
    if (r === undefined) return undefined;
    return r?.cursos.find((c) => c.codigo === this.codigo()) ?? null;
  });

  /** Los demás cursos, para seguir mirando, con su número de la ruta */
  protected readonly otros = computed(() => {
    const cursos = this.ruta()?.cursos ?? [];
    return cursos
      .map((c, i) => ({ c, numero: c.en_ruta ? i + 1 : 0 }))
      .filter(({ c }) => c.codigo !== this.codigo())
      .slice(0, 3);
  });

  protected readonly total = computed(() => this.ruta()?.total ?? 0);
  protected readonly destino = computed(() => this.ruta()?.destino ?? null);

  protected readonly tramos = computed<Tramo[]>(() => {
    const c = this.curso();
    const r = this.ruta();
    if (!c || !r) return [];
    return Array.from({ length: r.total }, (_, k) =>
      k < r.cubiertas ? 'si' : k < c.antes ? 'antes' : k < c.llegas ? 'nuevo' : '',
    );
  });

  protected datos(c: CursoRuta): string[] {
    return ['Curso gratuito del SEPE', ...datosCurso(c).split(' · ').filter(Boolean)];
  }

  /** Móvil: «Gratuito · 25 h · Presencial u online» (prototipo móvil) */
  protected datosMovil(c: CursoRuta): string {
    return ['Gratuito', ...datosCurso(c).split(' · ').filter(Boolean)].join(' · ');
  }

  protected titular(c: CursoRuta): string {
    const suma = c.llegas - c.antes;
    if (suma === 1) return 'Ganas una competencia';
    if (suma > 1) return `Ganas ${suma} competencias`;
    return c.ofertas === 1
      ? 'Lo pide una oferta de tu destino'
      : `Lo piden ${c.ofertas} ofertas de tu destino`;
  }

  protected volver(): void {
    if (!document.querySelector('dialog[open]')) this.router.navigate(['/formacion']);
  }
}
