// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input } from '@angular/core';
import { Building2, ClipboardPlus, LucideAngularModule } from 'lucide-angular';

import { tono } from './encaje';

/** Quién publica la oferta: la inicial de la empresa o, si no se sabe (las oficinas de
 *  empleo y el ECyL no la dan), un edificio en gris. Una oferta pegada lleva un portapapeles. */
@Component({
  selector: 'app-sello',
  imports: [LucideAngularModule],
  template: `
    @if (pegada()) {
      <lucide-icon [img]="iconos.ClipboardPlus" [size]="grande() ? 24 : 18" />
    } @else if (empresa(); as e) {
      {{ e[0].toUpperCase() }}
    } @else {
      <lucide-icon [img]="iconos.Building2" [size]="grande() ? 24 : 18" />
    }
  `,
  styleUrl: './sello.css',
  host: {
    'aria-hidden': 'true',
    '[class]': 'clase()',
    '[class.grande]': 'grande()',
  },
})
export class Sello {
  readonly empresa = input<string | null>(null);
  readonly pegada = input(false);
  readonly grande = input(false);

  protected readonly iconos = { Building2, ClipboardPlus };
  protected readonly clase = computed(() => {
    const e = this.empresa();
    return !this.pegada() && e ? `t${tono(e)}` : 'gris';
  });
}
