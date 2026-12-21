// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, signal, viewChild } from '@angular/core';

import { Efectos, crearEfectos, prepararLienzo } from '../../nucleo/ui/efectos';

type Color = [number, number, number];
type Fase = 'pregunta' | 'escucha' | 'informe';

const FASES: { fase: Fase; dura: number }[] = [
  { fase: 'pregunta', dura: 2600 },
  { fase: 'escucha', dura: 4200 },
  { fase: 'informe', dura: 3400 },
];
/** Del velo más claro al cuerpo de la gota */
const COLORES: Record<Fase, Color[]> = {
  pregunta: [
    [91, 79, 245],
    [123, 112, 255],
    [155, 147, 255],
  ],
  escucha: [
    [255, 255, 255],
    [205, 199, 255],
    [139, 130, 250],
  ],
  informe: [
    [22, 163, 74],
    [52, 211, 153],
    [134, 239, 172],
  ],
};
/** De fuera adentro: dos velos que se deforman con la voz y el cuerpo de la gota */
const CAPAS = [
  { radio: 1.2, onda: 0.3, alfa: 0.2, color: 2 },
  { radio: 1.1, onda: 0.2, alfa: 0.42, color: 1 },
  { radio: 1, onda: 0.1, alfa: 1, color: 0 },
];

const rgba = (c: Color, alfa: number) => `rgba(${c.map(Math.round)},${alfa})`;

/** Tarjeta del Entrenador: la gota de la aplicación pregunta, escucha y entrega el informe. */
@Component({
  selector: 'app-gota',
  template: `
    <canvas #lienzo aria-hidden="true"></canvas>
    <div class="dice" aria-hidden="true">
      <span [class.on]="fase() === 'pregunta'">Te pregunta</span>
      <span class="tu" [class.on]="fase() === 'escucha'">Te escucha</span>
      <span [class.on]="fase() === 'informe'">
        <svg viewBox="0 0 24 24"><path pathLength="1" d="M20 6 9 17l-5-5" /></svg>Informe listo
      </span>
    </div>
  `,
  styleUrl: './gota.css',
})
export class Gota {
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly efectos = crearEfectos();
  protected readonly fase = signal<Fase>(this.efectos.quieto ? 'informe' : 'pregunta');

  constructor() {
    afterNextRender(() => {
      const lienzo = this.lienzo().nativeElement;
      const x = lienzo.getContext('2d');
      if (x) this.vivir(lienzo, x, this.efectos);
    });
  }

  private vivir(lienzo: HTMLCanvasElement, x: CanvasRenderingContext2D, efectos: Efectos): void {
    const visible = efectos.viendo(lienzo, 0.2);
    const color = COLORES[this.fase()].map((c) => [...c] as Color);
    let i = FASES.findIndex((f) => f.fase === this.fase());
    let fin = FASES[i].dura;
    let nivel = 0;
    let reloj = 0;
    let antes = 0;
    let informe = -1e9;

    efectos.cadaFotograma((ahora) => {
      const dt = Math.min(50, ahora - antes);
      antes = ahora;
      if (!visible()) return;
      reloj += dt;
      if (reloj > fin && !efectos.quieto) {
        i = (i + 1) % FASES.length;
        fin = reloj + FASES[i].dura;
        this.fase.set(FASES[i].fase);
        if (FASES[i].fase === 'informe') informe = reloj;
      }
      const fase = FASES[i].fase;
      const s = efectos.quieto ? 0 : reloj / 1000;

      // Una voz fingida: sube y baja como al hablar
      let voz = 0;
      if (fase === 'escucha') voz = 0.45 + 0.55 * Math.abs(Math.sin(s * 4.3) * Math.sin(s * 1.7));
      if (fase === 'pregunta') voz = 0.25 + 0.4 * Math.abs(Math.sin(s * 3.6) * Math.sin(s * 1.3));
      nivel += (voz - nivel) * 0.07;
      color.forEach((c, k) => c.forEach((_, j) => (c[j] += (COLORES[fase][k][j] - c[j]) * 0.06)));

      const { ancho, alto } = prepararLienzo(lienzo, x);
      // Como en gota.css: debajo del texto en el móvil y a la derecha en el resto
      const estrecho = innerWidth <= 600;
      const cx = ancho * (estrecho ? 0.5 : 0.71);
      const cy = alto * (estrecho ? 0.71 : 0.5);
      const R = estrecho ? Math.min(ancho * 0.2, alto * 0.165) : Math.min(ancho * 0.1, alto * 0.2);

      CAPAS.forEach((capa, n) => {
        x.beginPath();
        for (let a = 0; a <= 120; a++) {
          const u = (a / 120) * Math.PI * 2;
          const onda =
            Math.sin(u * 2 + s * (0.9 + n * 0.25) + n) * 0.5 +
            Math.sin(u * 3 - s * (1.2 - n * 0.2) + n * 2) * 0.32 +
            Math.sin(u * 5 + s * 1.6) * 0.18 * nivel;
          const z =
            R * (capa.radio + nivel * (0.2 - n * 0.05) + onda * capa.onda * (0.28 + nivel * 0.9));
          x.lineTo(cx + Math.cos(u) * z, cy + Math.sin(u) * z);
        }
        x.closePath();
        const alfa = fase === 'informe' && n < 2 ? capa.alfa * 0.35 : capa.alfa;
        const claro = color[Math.min(2, capa.color + 1)];
        const g = x.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
        g.addColorStop(0, rgba(color[capa.color], alfa));
        g.addColorStop(1, rgba(n === 2 ? claro : color[capa.color], alfa));
        x.fillStyle = g;
        x.fill();
      });

      // Al terminar: dos ondas que se expanden desde la gota
      if (fase !== 'informe') return;
      for (let o = 0; o < 2; o++) {
        const u = (reloj - informe - o * 260) / 1500;
        if (u < 0 || u > 1) continue;
        x.beginPath();
        x.arc(cx, cy, R * (1.02 + (1 - Math.pow(1 - u, 3)) * 0.75), 0, 6.283);
        x.strokeStyle = `rgba(134,239,172,${(1 - u) * 0.55})`;
        x.lineWidth = 2;
        x.stroke();
      }
    });
  }
}
