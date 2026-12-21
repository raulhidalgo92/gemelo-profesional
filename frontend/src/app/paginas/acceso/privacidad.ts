// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component } from '@angular/core';
import { ChevronDown, LucideAngularModule } from 'lucide-angular';

import { SECCIONES_PRIVACIDAD, VERSION_PRIVACIDAD } from './privacidad.textos';

/** Política de privacidad dentro de la aplicación. */
@Component({
  selector: 'app-privacidad',
  imports: [LucideAngularModule],
  template: `
    <div class="pagina-estrecha">
      <header class="cabecera-pagina">
        <div>
          <h1 class="titulo-pagina">Política de privacidad</h1>
          <p class="subtitulo-pagina">Cómo tratamos tus datos y qué puedes hacer.</p>
        </div>
      </header>

      <div class="hoja max-lg:hidden">
        @for (s of secciones; track s.titulo) {
          <section>
            <h2 class="apartado-titulo">{{ s.titulo }}</h2>
            <p class="mt-1.5 text-[15px] leading-[1.75] text-tinta-suave">{{ s.texto }}</p>
          </section>
        }
      </div>

      <!-- Móvil y tableta: apartados plegables, el primero abierto (prototipo móvil) -->
      <div class="legal lg:hidden">
        @for (s of secciones; track s.titulo) {
          <details [open]="$first">
            <summary>
              {{ s.titulo }}
              <lucide-icon [img]="iconos.ChevronDown" [size]="16" />
            </summary>
            <p>{{ s.texto }}</p>
          </details>
        }
      </div>
      <p class="fuentes lg:hidden">Versión {{ version }}</p>
    </div>
  `,
  styles: `
    .legal {
      overflow: hidden;
      border-radius: 20px;
      background: var(--color-superficie);
      box-shadow: inset 0 0 0 1px var(--color-borde);
    }
    details + details {
      border-top: 1px solid #f0f0f3;
    }
    summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 56px;
      padding: 0 16px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      list-style: none;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    summary lucide-icon {
      flex: none;
      color: var(--color-tinta-tenue);
      transition: transform 0.25s;
    }
    details[open] summary lucide-icon {
      transform: rotate(180deg);
    }
    details p {
      padding: 0 16px 16px;
      color: var(--color-tinta-suave);
      font-size: 14.5px;
      line-height: 1.55;
    }
  `,
})
export class PrivacidadPagina {
  protected readonly iconos = { ChevronDown };
  protected readonly secciones = SECCIONES_PRIVACIDAD;
  protected readonly version = VERSION_PRIVACIDAD;
}
