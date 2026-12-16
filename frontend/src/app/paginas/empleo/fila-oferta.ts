// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArrowRight, ChevronRight, LucideAngularModule, MapPin } from 'lucide-angular';

import { OfertaResumen } from '../../nucleo/empleo.service';
import { publicada } from './encaje';
import { Sello } from './sello';

/** Una oferta en la lista: quién, qué, dónde y cuántas de sus competencias tienes. Las
 *  competencias no se enumeran aquí: el detalle está en la página de la oferta. */
@Component({
  selector: 'app-fila-oferta',
  imports: [LucideAngularModule, RouterLink, Sello],
  template: `
    @let o = oferta();
    <a class="fila" [routerLink]="['/empleo', o.id]" queryParamsHandling="preserve">
      <app-sello [empresa]="o.empresa" />
      <span class="tx">
        <b>{{ o.titulo }}</b>
        <small class="escritorio">
          @if (o.empresa) {
            <span class="ancho">{{ o.empresa }} · </span>
          }
          {{ o.lugar ?? 'Sin lugar indicado' }}
          @if (fecha(); as f) {
            <span class="ancho"> · {{ f }}</span>
          }
        </small>
        <!-- Móvil y tableta: dónde y cuánto encaja, en una línea (prototipo móvil) -->
        <span class="encaje movil">
          <span class="lugar"
            ><lucide-icon [img]="iconos.MapPin" [size]="13" /><span>{{
              o.lugar ?? 'Sin lugar'
            }}</span></span
          >
          <span class="linea" aria-hidden="true"><i [style.width.%]="porcentaje()"></i></span>
          <b>{{ cuantas() }}</b>
        </span>
      </span>
      <span class="cuantas">
        <span
          ><b>{{ cuantas() }}</b> competencias</span
        >
        <span class="linea" aria-hidden="true"><i [style.width.%]="porcentaje()"></i></span>
      </span>
      <lucide-icon class="ir escritorio" [img]="iconos.ArrowRight" [size]="16" />
      <lucide-icon class="ir-movil movil" [img]="iconos.ChevronRight" [size]="16" />
    </a>
  `,
  styleUrl: './fila-oferta.css',
})
export class FilaOferta {
  readonly oferta = input.required<OfertaResumen>();

  protected readonly iconos = { ArrowRight, ChevronRight, MapPin };
  protected readonly cuantas = computed(
    () => `${this.oferta().cubiertas} de ${this.oferta().competencias_total}`,
  );
  protected readonly porcentaje = computed(
    () => (100 * this.oferta().cubiertas) / Math.max(this.oferta().competencias_total, 1),
  );
  protected readonly fecha = computed(() => publicada(this.oferta().publicada_en));
}
