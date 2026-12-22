// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, DestroyRef, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, Scroll } from '@angular/router';
import { filter, take } from 'rxjs';

import { APARTADOS, Cabecera } from './cabecera';
import { Cierre } from './cierre';
import { Comparador } from './comparador';
import { Datos } from './datos';
import { crearEfectos } from '../../nucleo/ui/efectos';
import { Frase } from './frase';
import { Historia } from './historia';
import { Tarjetas } from './tarjetas';

/** Portada pública: qué es el gemelo, qué hace cada módulo, sus datos y la privacidad. */
@Component({
  selector: 'app-portada',
  imports: [Cabecera, Cierre, Comparador, Datos, Frase, Historia, Tarjetas],
  templateUrl: './portada.html',
  styleUrls: ['./base.css', './portada.css'],
})
export class PortadaPagina {
  /** Apartado en el que está la página: se resalta en el menú (solo en el ordenador) */
  protected readonly actual = signal<string | null>(null);
  protected readonly velo = signal(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly efectos = crearEfectos();

  constructor() {
    const mirar = () => {
      this.actual.set(innerWidth > 900 ? this.apartadoVisible() : null);
    };
    // Al volver desde otra página o abrir un enlace con ancla, el enrutador sube arriba del todo:
    // se salta al apartado justo después
    const fragmento = inject(ActivatedRoute).snapshot.fragment;
    if (APARTADOS.some((a) => a.id === fragmento)) {
      const llegada = inject(Router)
        .events.pipe(
          filter((e) => e instanceof Scroll),
          take(1),
        )
        .subscribe(() => this.efectos.esperar(0, () => this.saltar(fragmento!)));
      inject(DestroyRef).onDestroy(() => llegada.unsubscribe());
    }
    afterNextRender(() => {
      mirar();
      this.efectos.escuchar(window, 'scroll', mirar, { passive: true });
      this.efectos.escuchar(window, 'resize', mirar);
    });
  }

  /**
   * Enlaces dentro de la página: si el destino está cerca, baja con suavidad; si está lejos, un
   * fundido y salto, en vez de pasar deprisa por todo lo de en medio.
   */
  protected ir(e: MouseEvent, id: string): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const { quieto } = this.efectos;
    // No se usa el enrutador: no hay cambio de página y volvería a subir arriba del todo
    history.replaceState(history.state, '', id ? `/#${id}` : '/');
    if (quieto) return this.saltar(id);
    if (Math.abs(this.altura(id) - scrollY) < innerHeight * 2) {
      return scrollTo({ top: this.altura(id), behavior: 'smooth' });
    }
    this.velo.set(true);
    this.efectos.esperar(230, () => {
      this.saltar(id);
      this.efectos.esperar(40, () => this.velo.set(false));
    });
  }

  private saltar(id: string): void {
    scrollTo({ top: this.altura(id), behavior: 'instant' });
  }

  private altura(id: string): number {
    const destino = id && this.host.querySelector(`#${id}`);
    if (!destino) return 0;
    // En el móvil las secciones empiezan debajo de la cabecera (scroll-margin-top)
    const margen = parseFloat(getComputedStyle(destino).scrollMarginTop) || 0;
    return destino.getBoundingClientRect().top + scrollY - margen;
  }

  /** El apartado que ocupa más de media pantalla */
  private apartadoVisible(): string | null {
    const ocupa = (arriba: Element, abajo = arriba) =>
      Math.min(abajo.getBoundingClientRect().bottom, innerHeight) -
      Math.max(arriba.getBoundingClientRect().top, 0);
    const visible = APARTADOS.find(({ id }) => {
      const el = this.host.querySelector(`#${id}`)!;
      // «Cómo funciona» abarca la frase y las tarjetas
      const hasta = id === 'modulos' ? this.host.querySelector('app-tarjetas')! : el;
      return ocupa(el, hasta) > innerHeight * 0.5;
    });
    return visible?.id ?? null;
  }
}
