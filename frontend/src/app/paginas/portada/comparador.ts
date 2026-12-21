// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { LucideAngularModule, MicOff, Trash2, X } from 'lucide-angular';

import { Aparece, crearEfectos, limitar, mezclar, suavizar } from '../../nucleo/ui/efectos';

/** Privacidad: el mismo currículum, tal como se sube y tal como lo recibe la IA. */
@Component({
  selector: 'app-comparador',
  imports: [Aparece, LucideAngularModule],
  template: `
    <section class="pri">
      <div class="cont re">
        <div>
          <h2 appAparece>Tus datos<br />son tuyos.</h2>
          <p class="sub" appAparece>
            La IA analiza tu experiencia, no quién eres. Mueve la línea y compruébalo.
          </p>
          <ul appAparece>
            @for (g of garantias; track g.texto) {
              <li>
                <span class="i"><lucide-icon [img]="g.icono" [size]="20" /></span>{{ g.texto }}
              </li>
            }
          </ul>
        </div>

        <div class="comp" appAparece [style.--x]="linea()">
          @for (deIA of [false, true]; track deIA) {
            <div class="cv" [class.ia]="deIA" [attr.aria-hidden]="deIA || null">
              <div class="qn">
                <span class="ft">L</span>
                <div>
                  <b><span class="dato">Laura Gómez Ruiz</span></b>
                  <small><span class="dato">laura&#64;ejemplo.com</span></small>
                  <small><span class="dato">600 123 456</span></small>
                </div>
              </div>
              <h4>Experiencia</h4>
              <p>
                Responsable de equipo administrativo en una empresa de logística. Ocho años en
                gestión contable y control presupuestario.
              </p>
              <h4>Formación</h4>
              <p>Grado en Administración y Dirección de Empresas</p>
              <h4>Idiomas</h4>
              <p>Inglés B2</p>
            </div>
          }
          <span class="et e1">Lo que subes</span><span class="et e2">Lo que ve la IA</span>
          <div class="raya"></div>
          <input
            type="range"
            min="0"
            max="100"
            [value]="linea()"
            (input)="mover($any($event.target).valueAsNumber)"
            aria-label="Comparar lo que subes con lo que ve la IA"
          />
        </div>
      </div>
    </section>
  `,
  styleUrls: ['./comun.css', './comparador.css'],
})
export class Comparador {
  protected readonly garantias = [
    { icono: Trash2, texto: 'Borramos el archivo en cuanto se lee' },
    { icono: MicOff, texto: 'No guardamos tu voz' },
    { icono: X, texto: 'Puedes eliminar tu cuenta cuando quieras' },
  ];
  /** Posición de la línea, en % */
  protected readonly linea = signal(78);
  private tocado = false;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const efectos = crearEfectos();
    afterNextRender(() => {
      const comp = host.querySelector<HTMLElement>('.comp')!;

      // Arrastre propio, desde cualquier punto; el control nativo queda para el teclado
      let gesto: 'no' | 'duda' | 'arrastra' = 'no';
      let [x0, y0] = [0, 0];
      const llevar = (e: MouseEvent) => {
        const caja = comp.getBoundingClientRect();
        this.mover(limitar((e.clientX - caja.left) / caja.width) * 100);
      };
      efectos.escuchar<PointerEvent>(comp, 'pointerdown', (e) => {
        if (e.button) return;
        [x0, y0] = [e.clientX, e.clientY];
        gesto = 'duda';
        if (e.pointerType !== 'mouse') return;
        gesto = 'arrastra';
        comp.setPointerCapture(e.pointerId);
        llevar(e);
      });
      efectos.escuchar<PointerEvent>(comp, 'pointermove', (e) => {
        // Con el dedo, solo si el gesto es horizontal: si es vertical, baja la página
        if (gesto === 'duda') {
          const [dx, dy] = [Math.abs(e.clientX - x0), Math.abs(e.clientY - y0)];
          if (dy > 6 && dy >= dx) gesto = 'no';
          else if (dx > 6) gesto = 'arrastra';
        }
        if (gesto === 'arrastra') llevar(e);
      });
      for (const fin of ['pointerup', 'pointercancel']) {
        efectos.escuchar(comp, fin, () => (gesto = 'no'));
      }
      efectos.escuchar<MouseEvent>(comp, 'click', (e) => {
        if (e.detail) llevar(e);
      });

      // La línea barre sola una vez; después la mueve quien visita la página
      efectos.alVer(comp, 0.55, () => {
        if (efectos.quieto) return this.linea.set(43);
        const reposo = comp.clientWidth < 480 ? 43 : 35;
        efectos.animar(
          2600,
          (q) => {
            if (this.tocado) return false;
            this.linea.set(
              q < 0.6
                ? mezclar(78, 18, suavizar(q / 0.6))
                : mezclar(18, reposo, suavizar((q - 0.6) / 0.4)),
            );
            return true;
          },
          400,
        );
      });
    });
  }

  protected mover(x: number): void {
    this.tocado = true;
    this.linea.set(x);
  }
}
