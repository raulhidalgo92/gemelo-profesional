// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Briefcase, ChevronRight, GraduationCap, LucideAngularModule, Mic } from 'lucide-angular';

import { Camino } from '../../nucleo/futuro.service';
import { diferenciaSalario, ETIQUETA, euros } from './caminos';

/** Cuántas competencias que faltan se nombran antes de los puntos suspensivos */
const NOMBRADAS = 5;

/**
 * Hoja de un camino en el móvil (prototipo móvil): cuánto llevas y el salario en dos cajas,
 * lo que te falta en tinta y, abajo, «Elegir como destino» o, si ya lo es, a dónde ir.
 */
@Component({
  selector: 'app-hoja-camino',
  imports: [LucideAngularModule, RouterLink],
  template: `
    @let c = camino();
    <small class="rotulo">{{ esDestino() ? 'Tu destino' : etiqueta[c.tipo] }}</small>
    <h2 class="mt-1 text-[21px] font-[650] tracking-[-0.02em]">
      {{ c.titulo }}
      @if (c.tipo === 'otro') {
        <button type="button" class="cambiar" (click)="cambiar.emit()">Cambiar</button>
      }
    </h2>
    <div class="my-4 grid grid-cols-2 gap-2.5">
      <div class="dato">
        <b>{{ c.tiene.length }} de {{ c.competencias_total }}</b>
        <small>competencias que ya tienes</small>
      </div>
      <div class="dato">
        <b>{{ c.salario === null ? '—' : euros(c.salario) }}</b>
        <small>{{ c.salario === null ? 'sin datos del salario' : diferencia() }}</small>
      </div>
    </div>
    <div class="banner-tinta faltan">
      <p>{{ faltan() }}</p>
      <span class="tramos" aria-hidden="true">
        @for (si of tramos(); track $index) {
          <i [class.si]="si"></i>
        }
      </span>
    </div>
    <div class="mt-[18px]">
      @if (esDestino()) {
        <nav class="caja-movil overflow-hidden" aria-label="Tu plan">
          <a routerLink="/empleo" class="fila-accion">
            <span class="ico"><lucide-icon [img]="iconos.Briefcase" [size]="17" /></span>
            <span class="tx">
              <b>Ofertas para ti</b>
              <small>{{ c.ofertas }} {{ c.ofertas === 1 ? 'abierta' : 'abiertas' }}</small>
            </span>
            <lucide-icon class="ir" [img]="iconos.ChevronRight" [size]="16" />
          </a>
          <a routerLink="/formacion" class="fila-accion">
            <span class="ico"><lucide-icon [img]="iconos.GraduationCap" [size]="17" /></span>
            <span class="tx">
              <b>Tu ruta de cursos</b>
              <small
                >{{ c.cursos.length }}
                {{ c.cursos.length === 1 ? 'curso gratuito' : 'cursos gratuitos' }}</small
              >
            </span>
            <lucide-icon class="ir" [img]="iconos.ChevronRight" [size]="16" />
          </a>
          <a routerLink="/entrenador" class="fila-accion">
            <span class="ico"><lucide-icon [img]="iconos.Mic" [size]="17" /></span>
            <span class="tx">
              <b>Practicar la entrevista</b>
              <small>Unos 10 minutos</small>
            </span>
            <lucide-icon class="ir" [img]="iconos.ChevronRight" [size]="16" />
          </a>
        </nav>
      } @else {
        <button type="button" class="boton-ancho" [disabled]="guardando()" (click)="elegir.emit()">
          Elegir como destino
        </button>
      }
    </div>
  `,
  styles: `
    .rotulo {
      color: var(--color-acento);
      font-size: 12px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .cambiar {
      margin-left: 6px;
      color: var(--color-acento);
      font-size: 14px;
      font-weight: 600;
      letter-spacing: 0;
    }
    .dato {
      padding: 14px;
      border-radius: 18px;
      background: var(--color-superficie);
      box-shadow: inset 0 0 0 1px var(--color-borde);
    }
    .dato b {
      display: block;
      font-size: 24px;
      font-weight: 650;
      letter-spacing: -0.03em;
    }
    .dato small {
      display: block;
      color: var(--color-tinta-suave);
      font-size: 13px;
    }
    .faltan {
      padding: 14px 16px;
      border-radius: 16px;
    }
    .faltan p {
      color: rgb(255 255 255 / 72%);
      font-size: 14px;
    }
    .tramos {
      display: flex;
      gap: 4px;
      margin-top: 12px;
    }
    .tramos i {
      flex: 1;
      height: 6px;
      border-radius: 3px;
      background: rgb(255 255 255 / 18%);
    }
    .tramos i.si {
      background: #a49cff;
    }
    .boton-ancho {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 52px;
      border-radius: 16px;
      background: var(--color-acento);
      color: #fff;
      font-size: 16px;
      font-weight: 600;
      transition: transform 0.1s;
    }
    .boton-ancho:active {
      transform: scale(0.98);
    }
    .boton-ancho:disabled {
      opacity: 0.6;
    }
  `,
})
export class HojaCamino {
  readonly camino = input.required<Camino>();
  readonly salarioActual = input<number | null>(null);
  readonly esDestino = input(false);
  readonly guardando = input(false);
  readonly elegir = output<void>();
  readonly cambiar = output<void>();

  protected readonly iconos = { Briefcase, ChevronRight, GraduationCap, Mic };
  protected readonly etiqueta = ETIQUETA;
  protected readonly euros = euros;

  protected readonly diferencia = computed(() =>
    diferenciaSalario(this.camino().salario, this.salarioActual()),
  );

  protected readonly tramos = computed(() => {
    const c = this.camino();
    return Array.from({ length: c.competencias_total }, (_, i) => i < c.tiene.length);
  });

  /** «Te faltan 7: análisis financiero, estadística, …» */
  protected readonly faltan = computed(() => {
    const f = this.camino().faltan;
    if (!f.length) return 'Ya tienes todas sus competencias.';
    const nombres = f.slice(0, NOMBRADAS).join(', ');
    return `${f.length === 1 ? 'Te falta una' : `Te faltan ${f.length}`}: ${nombres}${f.length > NOMBRADAS ? '…' : '.'}`;
  });
}
