// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, inject, signal } from '@angular/core';
import { Briefcase, Compass, GraduationCap, LucideAngularModule, Mic } from 'lucide-angular';

import { Encaje } from './encaje';
import { crearEfectos, limitar } from '../../nucleo/ui/efectos';
import { Gota } from './gota';

/** Los cuatro módulos: tarjetas que se apilan al bajar, con un solo dibujo en cada una. */
@Component({
  selector: 'app-tarjetas',
  imports: [Encaje, Gota, LucideAngularModule],
  templateUrl: './tarjetas.html',
  styleUrls: ['./comun.css', './tarjetas.css'],
})
export class Tarjetas {
  protected readonly iconos = { Briefcase, Compass, GraduationCap, Mic };

  /** Destinos de ejemplo; `y` es su altura en la tarjeta, en % */
  protected readonly caminos = [
    { nombre: 'Tesorero de banco', y: 16, color: '#8fd6f7' },
    { nombre: 'Científico de datos', y: 84, color: '#f2bdf6' },
    // El último se dibuja encima de los otros dos
    { nombre: 'Analista contable', y: 50, color: '#fff' },
  ];
  protected readonly elegido = signal<string | null>(null);
  protected readonly caminosVistos = signal(false);

  /** Cursos de ejemplo; `alto` es la altura de su escalón, en % */
  protected readonly cursos = [
    { nombre: 'Gestión contable con SAP', ofertas: 9, alto: 24 },
    { nombre: 'Análisis de estados financieros', ofertas: 14, alto: 37 },
    { nombre: 'Administración de una entidad financiera', ofertas: 26, alto: 69 },
  ];
  protected readonly cursosVistos = signal(false);
  protected readonly cuenta = signal(this.cursos.map((c) => c.ofertas));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const efectos = crearEfectos();
    afterNextRender(() => {
      const tarjetas = [...host.querySelectorAll<HTMLElement>('.mod')];

      efectos.alVer(tarjetas[0], 0.4, () => this.caminosVistos.set(true));
      efectos.alVer(tarjetas[2], 0.45, () => {
        this.cursosVistos.set(true);
        if (efectos.quieto) return;
        // Cada escalón empieza a contar un poco después que el anterior
        const [ms, espera] = [1300, 160];
        const total = ms + espera * (this.cursos.length - 1);
        efectos.animar(
          total,
          (q) =>
            this.cuenta.set(
              this.cursos.map((c, i) => {
                const propio = limitar((q * total - i * espera) / ms);
                return Math.round(c.ofertas * (1 - Math.pow(1 - propio, 3)));
              }),
            ),
          250,
        );
      });

      // La tarjeta que queda debajo se encoge un poco mientras la siguiente la cubre
      const apilar = () => {
        const activo = !efectos.quieto && innerWidth > 900 && innerHeight > 700;
        tarjetas.forEach((tarjeta, i) => {
          const siguiente = tarjetas[i + 1];
          if (!siguiente) return;
          const arriba = siguiente.getBoundingClientRect().top;
          const tapada = limitar(1 - (arriba - 110) / tarjeta.offsetHeight);
          tarjeta.style.transform = activo ? `scale(${1 - tapada * 0.045})` : '';
        });
      };
      apilar();
      efectos.escuchar(window, 'scroll', apilar, { passive: true });
      efectos.escuchar(window, 'resize', apilar);
    });
  }

  /** Cinta desde «Hoy» hasta la altura de su destino */
  protected cinta(y: number): string {
    return `M30 72C49 72 46 ${y} 65 ${y}H101`;
  }
}
