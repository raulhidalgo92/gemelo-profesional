// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import {
  ArrowRight,
  Briefcase,
  ChevronRight,
  ClipboardPlus,
  ExternalLink,
  GraduationCap,
  LucideAngularModule,
  Mic,
} from 'lucide-angular';
import { catchError, map, of, throwError } from 'rxjs';

import { EmpleoService, Encaje, FUENTES } from '../../nucleo/empleo.service';
import { EsqueletoAccesos, EsqueletoFilas } from '../../nucleo/ui/esqueletos';
import { conEsqueleto } from '../../nucleo/esqueleto';
import { CompetenciaCubierta } from '../../nucleo/futuro.service';
import { GemeloService } from '../../nucleo/gemelo.service';
import { mayuscula } from '../../nucleo/texto';
import { fraseEncaje, publicada, textoCursos, tituloEncaje } from './encaje';
import { FilaOferta } from './fila-oferta';
import { Sello } from './sello';

/** Lo que muestra la página, venga de una oferta abierta o de una pegada */
interface Vista extends Encaje {
  titulo: string;
  empresa: string | null;
  pegada: boolean;
  /** Empresa, lugar, salario, jornada y contrato que se conozcan */
  datos: string[];
  /** Enlace a la oferta original (solo en las abiertas) */
  original: { url: string; fuente: string; cuando: string | null } | null;
  /** Nombre de la fuente de la que se ha retirado la oferta (su enlace ya no lleva a ella) */
  retirada: string | null;
}

/** Página de una oferta: cuánto encaja contigo y qué puedes hacer. Nada más. */
@Component({
  selector: 'app-oferta',
  imports: [EsqueletoAccesos, EsqueletoFilas, FilaOferta, LucideAngularModule, RouterLink, Sello],
  templateUrl: './oferta.html',
  styleUrl: './oferta.css',
  // Escape vuelve a la lista, como el atrás del navegador
  host: { '(document:keydown.escape)': 'volver()' },
})
export class OfertaPagina {
  private readonly servicio = inject(EmpleoService);
  private readonly router = inject(Router);

  /** Parámetro de la ruta; sin él, es la última oferta pegada */
  readonly id = input<string>();

  protected readonly iconos = {
    ArrowRight,
    Briefcase,
    ChevronRight,
    ClipboardPlus,
    ExternalLink,
    GraduationCap,
    Mic,
  };

  /** La oferta; false si ya no existe (404) y null si no se ha podido cargar */
  private readonly abierta = rxResource({
    params: () => this.id(),
    stream: ({ params }) =>
      params
        ? conEsqueleto(
            this.servicio
              .oferta(Number(params))
              .pipe(
                catchError((e: HttpErrorResponse) =>
                  e.status === 404 ? of(false as const) : throwError(() => e),
                ),
              ),
          )
        : of(null),
  });

  /** La oferta abierta no se ha podido cargar (error de red o del servidor) */
  protected readonly fallo = computed(
    () => !!this.id() && !this.abierta.isLoading() && this.abierta.value() === null,
  );

  /** undefined: cargando · null: no existe (o la pegada ya no está en memoria) */
  protected readonly vista = computed<Vista | null | undefined>(() => {
    if (!this.id()) {
      const p = this.servicio.pegada();
      return (
        p && {
          ...p,
          titulo: p.titulo ?? 'Oferta pegada',
          empresa: null,
          pegada: true,
          datos: ['Oferta pegada por ti'],
          original: null,
          retirada: null,
        }
      );
    }
    if (this.abierta.isLoading()) return undefined;
    const o = this.abierta.hasValue() ? this.abierta.value() : null;
    if (!o) return null;
    return {
      ...o,
      pegada: false,
      datos: [o.empresa, o.lugar, o.salario, o.jornada, o.contrato].filter((x): x is string => !!x),
      original: o.url
        ? { url: o.url, fuente: FUENTES[o.fuente] ?? o.fuente, cuando: publicada(o.publicada_en) }
        : null,
      retirada: o.retirada ? (FUENTES[o.fuente] ?? o.fuente) : null,
    };
  });

  protected readonly tramos = computed(() => {
    const v = this.vista();
    return v ? Array.from({ length: v.competencias_total }, (_, i) => i < v.cubiertas) : [];
  });

  protected readonly mayuscula = mayuscula;

  /** Móvil: las competencias que has demostrado en el Entrenador salen en verde */
  private readonly demostradas = toSignal(
    inject(GemeloService)
      .competencias()
      .pipe(
        map((cs) => new Set(cs.filter((c) => c.demostrada).map((c) => c.titulo))),
        catchError(() => of(new Set<string>())),
      ),
    { initialValue: new Set<string>() },
  );

  protected demostrada(t: CompetenciaCubierta): boolean {
    return this.demostradas().has(t.por);
  }

  protected hayDemostradas(v: Vista): boolean {
    return v.tiene.some((t) => this.demostrada(t));
  }

  /** Las demostradas, primero */
  protected ordenTiene(v: Vista): CompetenciaCubierta[] {
    return [...v.tiene].sort((a, b) => +this.demostrada(b) - +this.demostrada(a));
  }

  protected frase(v: Vista): string {
    return fraseEncaje(v.faltan.length, v.cursos);
  }

  protected titular(v: Vista): string {
    return tituloEncaje(v.cubiertas, v.competencias_total);
  }

  protected cursos(v: Vista): string {
    return textoCursos(v.cursos, v.faltan.length);
  }

  /** Vuelve a la lista tal como estaba: si venías filtrada por un curso (`?curso=`), sigue así */
  protected volver(): void {
    if (!document.querySelector('dialog[open]'))
      this.router.navigate(['/empleo'], { queryParamsHandling: 'preserve' });
  }
}
