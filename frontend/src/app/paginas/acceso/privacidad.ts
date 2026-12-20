// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Location } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ArrowLeft, ChevronDown, LucideAngularModule } from 'lucide-angular';

import { SesionService } from '../../nucleo/sesion.service';
import { Logo } from '../../nucleo/ui/logo';

/** Política de privacidad (versión 2026-12, la que se registra al aceptar el consentimiento). */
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
      <p class="fuentes lg:hidden">Versión 2026-12</p>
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
  protected readonly secciones = [
    {
      titulo: 'Quién trata tus datos y para qué',
      texto:
        'Esta aplicación es un prototipo desarrollado como Trabajo Fin de Grado en la Universidad Internacional de La Rioja. Tus datos se usan únicamente para crear tu gemelo profesional y ofrecerte recomendaciones de empleo, formación y trayectoria. La base legal es tu consentimiento, que puedes retirar en cualquier momento.',
    },
    {
      titulo: 'Qué datos guardamos',
      texto:
        'Tu nombre, tu correo, tu contraseña cifrada, la fecha y versión de este consentimiento, y las competencias y la experiencia que extraemos de tu currículum. El archivo del CV se elimina nada más analizarlo. No guardamos audio ni vídeo de las entrevistas simuladas: la voz se transcribe y se descarta.',
    },
    {
      titulo: 'Inteligencia artificial',
      texto:
        'Para analizar tu CV usamos modelos de lenguaje que se ejecutan en servidores de la Unión Europea. Antes de enviarles el texto, sustituimos tus datos identificativos (nombre, correo, teléfono, documento de identidad) por marcadores.',
    },
    {
      titulo: 'Entrenador: tu voz y tus documentos',
      texto:
        'Si dictas una respuesta o conversas por voz con el entrenador, tu voz se envía en ese momento a un modelo de Google (Gemini) que se ejecuta en servidores de la Unión Europea, para pasarla a texto y responderte. A diferencia del texto, la voz no se puede seudonimizar antes de enviarla, así que evita decir datos que te identifiquen, como tu nombre completo, tu teléfono o tu dirección. No guardamos el audio ni lo usamos para identificarte: solo queda el texto de tus respuestas. Para que el entrenador te salude y te lea sus mensajes en voz alta, a ese modelo le llega tu nombre de pila, pero nunca tus apellidos ni tus datos de contacto. Si adjuntas un documento a una respuesta, guardamos solo su texto, sin datos de contacto, y el archivo se elimina.',
    },
    {
      titulo: 'Tus derechos',
      texto:
        'Puedes acceder a tus datos, corregirlos o borrar tu cuenta con todos sus datos desde la propia aplicación. También puedes reclamar ante la Agencia Española de Protección de Datos.',
    },
  ];
}

/** La misma página sin menú lateral, para quien aún no ha entrado en la aplicación. */
@Component({
  selector: 'app-privacidad-publica',
  imports: [Logo, LucideAngularModule, PrivacidadPagina],
  template: `
    <div class="px-5 py-8 sm:px-10 sm:py-10">
      <header class="pagina-estrecha mb-12 flex items-center justify-between gap-4">
        <app-logo [tamano]="32" />
        <button type="button" class="boton-secundario h-10 px-4 text-sm" (click)="volver()">
          <lucide-icon [img]="iconoVolver" [size]="16" />
          Volver
        </button>
      </header>
      <app-privacidad />
    </div>
  `,
})
export class PrivacidadPublicaPagina {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly inicio = computed(() => (this.sesion.conSesion() ? '/bienvenida' : '/registro'));

  protected readonly iconoVolver = ArrowLeft;

  /** Vuelve a la pantalla anterior; si se abrió directamente, a la de inicio. */
  protected volver(): void {
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) {
      this.location.back();
    } else {
      this.router.navigateByUrl(this.inicio());
    }
  }
}
