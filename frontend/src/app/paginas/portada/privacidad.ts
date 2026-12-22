// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { SECCIONES_PRIVACIDAD, VERSION_PRIVACIDAD } from '../acceso/privacidad.textos';
import { Cabecera } from './cabecera';
import { crearEfectos, limitar, mezclar } from '../../nucleo/ui/efectos';
import { Pie } from './pie';

/** Política de privacidad pública: con la cabecera, el ancho y el pie de la portada. */
@Component({
  selector: 'app-privacidad-publica',
  imports: [Cabecera, Pie],
  template: `
    <app-cabecera />
    <main class="cont">
      <div class="titulo">
        <h1>Política de privacidad</h1>
        <p class="sub">Cómo tratamos tus datos y qué puedes hacer.</p>
        <p class="version">Versión {{ version }}</p>
        <nav aria-label="Apartados">
          @for (s of secciones; track s.id) {
            <a
              [href]="'/privacidad#' + s.id"
              [class.aqui]="actual() === s.id"
              [attr.aria-current]="actual() === s.id ? 'true' : null"
              (click)="ir($event, s.id)"
              >{{ s.titulo }}</a
            >
          }
        </nav>
      </div>
      <div class="texto">
        @for (s of secciones; track s.titulo) {
          <section [id]="s.id">
            <h2>{{ s.titulo }}</h2>
            <p>{{ s.texto }}</p>
          </section>
        }
      </div>
    </main>
    <app-pie />
  `,
  styleUrls: ['./comun.css', './base.css', './privacidad.css'],
})
export class PrivacidadPublicaPagina {
  protected readonly secciones = SECCIONES_PRIVACIDAD;
  protected readonly version = VERSION_PRIVACIDAD;
  /** Apartado que se está leyendo: se resalta en el índice (solo en el ordenador) */
  protected readonly actual = signal(SECCIONES_PRIVACIDAD[0].id);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly efectos = crearEfectos();
  /** Tras pulsar en el índice manda lo pulsado hasta que termina el desplazamiento */
  private hasta = 0;

  constructor() {
    const fragmento = inject(ActivatedRoute).snapshot.fragment;
    afterNextRender(() => {
      this.efectos.escuchar(window, 'scroll', () => this.mirar(), { passive: true });
      // El enrutador sube arriba del todo al abrir la página: se salta después
      if (SECCIONES_PRIVACIDAD.some((s) => s.id === fragmento)) {
        this.efectos.esperar(100, () => this.bajar(fragmento!, 'instant'));
      }
    });
  }

  protected ir(e: MouseEvent, id: string): void {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState(history.state, '', `/privacidad#${id}`);
    this.bajar(id, this.efectos.quieto ? 'instant' : 'smooth');
  }

  private bajar(id: string, behavior: ScrollBehavior): void {
    this.actual.set(id);
    this.hasta = performance.now() + 1000;
    this.host.querySelector(`#${id}`)!.scrollIntoView({ behavior });
  }

  /**
   * La línea de lectura baja por la pantalla a medida que avanza la página: así también se
   * resaltan los últimos apartados, que no llegan a subir hasta arriba.
   */
  private mirar(): void {
    if (performance.now() < this.hasta) return;
    const recorrido = document.documentElement.scrollHeight - innerHeight;
    const linea = mezclar(180, innerHeight - 120, limitar(scrollY / Math.max(1, recorrido)));
    const pasados = [...this.host.querySelectorAll('main section')].filter(
      (s) => s.getBoundingClientRect().top <= linea,
    );
    this.actual.set((pasados.at(-1) ?? this.host.querySelector('main section')!).id);
  }
}
