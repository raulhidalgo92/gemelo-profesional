// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ArrowRight, ChevronDown, LucideAngularModule, X } from 'lucide-angular';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  map,
  Observable,
  of,
  switchMap,
  throwError,
} from 'rxjs';

import { EsqueletoFilas } from '../../nucleo/ui/esqueletos';
import { conEsqueleto } from '../../nucleo/esqueleto';
import { CursoRuta, FormacionService, Ruta } from '../../nucleo/formacion.service';
import { FilaCurso } from './fila-curso';
import { Medidor } from './medidor';

const NUMEROS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco'];
/** Cursos a la vista antes de «Ver N más», como en Empleo */
export const PRIMEROS = 5;

/** «Formación»: los cursos del SEPE que te acercan a tu destino, en el orden en que
 *  conviene hacerlos. Desde una oferta de Empleo (`?oferta=`), solo los que pide. */
@Component({
  selector: 'app-formacion',
  imports: [EsqueletoFilas, FilaCurso, LucideAngularModule, Medidor, RouterLink],
  templateUrl: './formacion.html',
  styleUrls: ['../empleo/filtro.css', './formacion.css'],
})
export class FormacionPagina {
  private readonly servicio = inject(FormacionService);
  private readonly router = inject(Router);

  protected readonly iconos = { ArrowRight, ChevronDown, X };

  /** undefined: cargando · null: error */
  protected readonly datos = signal<Ruta | null | undefined>(undefined);
  protected readonly verTodos = signal(false);

  protected readonly enRuta = computed(() => this.datos()?.cursos.filter((c) => c.en_ruta) ?? []);
  protected readonly extra = computed(() => this.datos()?.cursos.filter((c) => !c.en_ruta) ?? []);
  protected readonly primero = computed(() => this.enRuta()[0] ?? null);
  /** Los de la ruta primero, numerados, y luego los demás. Con oferta, solo los que pide,
   *  como una ruta más corta: lo que llevas al terminar cada uno cuenta solo esos cursos. */
  private readonly lista = computed(() => {
    const d = this.datos();
    const cursos = [...this.enRuta(), ...this.extra()];
    if (!d?.oferta) return cursos;
    const pide = d.oferta.cursos;
    let llevas = d.cubiertas;
    return cursos
      .filter((c) => pide.includes(c.codigo))
      .map((c) => {
        const antes = llevas;
        llevas += c.llegas - c.antes;
        return { ...c, antes, llegas: llevas };
      });
  });
  protected readonly visibles = computed(() =>
    this.verTodos() ? this.lista() : this.lista().slice(0, PRIMEROS),
  );
  protected readonly ocultos = computed(() => this.lista().length - this.visibles().length);

  constructor() {
    // La primera vez, con las siluetas; al quitar el filtro de la oferta, la lista se
    // sustituye sin más (y la ruta se vuelve a calcular al entrar, como siempre)
    let primera = true;
    inject(ActivatedRoute)
      .queryParamMap.pipe(
        map((p) => p.get('oferta') ?? ''),
        distinctUntilChanged(),
        switchMap((oferta) => {
          const peticion = this.pedir(oferta);
          const conCarga = primera
            ? conEsqueleto(peticion)
            : peticion.pipe(catchError(() => of(null)));
          primera = false;
          return conCarga;
        }),
        takeUntilDestroyed(),
      )
      .subscribe((d) => {
        this.datos.set(d);
        this.verTodos.set(false);
      });
  }

  /** Orden del curso en la lista (0 si no está en la ruta) */
  protected numero(c: CursoRuta): number {
    return c.en_ruta
      ? this.lista()
          .filter((x) => x.en_ruta)
          .indexOf(c) + 1
      : 0;
  }

  /** «Tres cursos y llegas a Analista financiera» */
  protected readonly resumen = computed(() => {
    const d = this.datos();
    const ruta = this.enRuta();
    if (!d?.destino) return '';
    if (d.oferta) {
      const n = this.lista().length;
      if (!n) return 'Ninguno de tus cursos enseña lo que te falta para esta oferta.';
      return n === 1
        ? 'Un curso te enseña lo que te falta para esta oferta.'
        : `${n} cursos te enseñan lo que te falta para esta oferta.`;
    }
    if (!ruta.length) {
      return d.cubiertas === d.total
        ? 'Ya tienes todo lo que pide el puesto.'
        : 'No hay cursos del SEPE para lo que te falta.';
    }
    const cursos = ruta.length === 1 ? 'Un curso' : `${ruta.length} cursos`;
    const completa = ruta[ruta.length - 1].llegas === d.total;
    if (completa) return `${cursos} y llegas a ${d.destino}.`;
    return `${cursos} ${ruta.length === 1 ? 'te acerca' : 'te acercan'} a ${d.destino}.`;
  });

  /** Una oferta que ya no existe (las ofertas caducan): se quita el filtro */
  private pedir(oferta: string): Observable<Ruta> {
    return this.servicio.ruta(true, oferta).pipe(
      catchError((e: HttpErrorResponse) => {
        if (e.status !== 404 || !oferta) return throwError(() => e);
        this.router.navigate(['/formacion'], { replaceUrl: true });
        return EMPTY;
      }),
    );
  }

  /** «dos competencias» */
  protected cuantas(n: number): string {
    const texto = NUMEROS[n] ?? String(n);
    return `${texto} ${n === 1 ? 'competencia' : 'competencias'}`;
  }
}
