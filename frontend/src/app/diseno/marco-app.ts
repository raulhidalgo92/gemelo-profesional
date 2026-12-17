// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRouteSnapshot,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import {
  Briefcase,
  ChevronLeft,
  Compass,
  GraduationCap,
  LucideAngularModule,
  Mic,
  Sparkles,
} from 'lucide-angular';
import { filter, map } from 'rxjs';

import { Logo } from '../nucleo/ui/logo';
import { MenuUsuario } from './menu-usuario';

/** Altura de desplazamiento a partir de la cual la barra de arriba se vuelve opaca (móvil). */
const PLIEGUE = 36;

/** Páginas de detalle (título «Oferta · Empleo»): a qué módulo vuelve la flecha del móvil */
const MODULOS: Record<string, string> = { Empleo: '/empleo', Formación: '/formacion' };

interface Titulo {
  texto: string;
  /** Móvil: a dónde vuelve «‹» (texto y ruta) en las pantallas de detalle y apiladas */
  volver?: [string, string];
  /** Pantalla apilada (Mi cuenta, Privacidad): se abre sobre la que estabas */
  apilada?: boolean;
  /** Práctica del Entrenador: a pantalla completa, con su propia barra y su caja de respuesta */
  practica?: boolean;
}

/** Título corto de la página (el de la ruta sin lo que va tras « · ») y, en una página de
 *  detalle, el módulo al que se vuelve. */
function tituloDe(ruta: ActivatedRouteSnapshot): Titulo {
  let r = ruta;
  while (r.firstChild) r = r.firstChild;
  const titulo = typeof r.routeConfig?.title === 'string' ? r.routeConfig.title : '';
  const [texto, modulo] = titulo.split(' · ');
  if (r.data['apilada']) return { texto, apilada: true };
  if (r.data['practica']) return { texto, practica: true };
  return { texto, volver: MODULOS[modulo] ? [modulo, MODULOS[modulo]] : undefined };
}

/**
 * Marco de la aplicación con sesión iniciada.
 *
 * En escritorio, menú lateral. En móvil y tableta, como en una app: el título grande de cada
 * página comparte línea con el avatar, una barra arriba que se vuelve translúcida al bajar y
 * muestra el título pequeño, y el menú de módulos abajo.
 */
@Component({
  selector: 'app-marco-app',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Logo, MenuUsuario, LucideAngularModule],
  host: { '(window:scroll)': 'alDesplazar()' },
  styles: `
    /* Práctica del Entrenador: a pantalla completa en el móvil y en blanco, sin márgenes abajo
       (la caja de respuesta va fija al pie) */
    .oculta {
      display: none !important;
    }
    main.en-practica {
      min-height: 100dvh;
      padding-top: 0;
      padding-bottom: 0;
      background: #fff;
    }
    @media (width >= 64rem) {
      main.en-practica {
        padding-top: 39px;
        padding-bottom: 0;
      }
    }
    .barra-movil {
      transition:
        background 0.2s,
        box-shadow 0.2s;
    }
    .barra-movil.plegada {
      background: rgb(247 247 249 / 86%);
      box-shadow: 0 1px 0 var(--color-borde);
      backdrop-filter: saturate(180%) blur(18px);
    }
    .barra-movil .titulo {
      opacity: 0;
      transform: translateY(4px);
      transition:
        opacity 0.2s,
        transform 0.2s;
    }
    .barra-movil.plegada .titulo {
      opacity: 1;
      transform: none;
    }
    .menu-movil.en-detalle {
      display: none;
    }
    .menu-movil {
      background: rgb(255 255 255 / 88%);
      box-shadow: 0 -1px 0 var(--color-borde);
      backdrop-filter: saturate(180%) blur(20px);
    }
    /* Iconos inactivos con al menos 3:1 sobre el fondo (WCAG 1.4.11, componentes de la interfaz) */
    .menu-movil a {
      color: #8a8a96;
      transition: color 0.2s;
    }
    .menu-movil a:active lucide-icon {
      transform: scale(0.88);
    }
    .menu-movil lucide-icon {
      transition: transform 0.15s;
    }
    .menu-movil a.activo {
      color: var(--color-acento);
    }
    .menu-movil a:focus-visible {
      outline: none;
      color: var(--color-tinta);
    }
  `,
  template: `
    <div class="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside
        class="sticky top-0 hidden h-dvh min-w-0 flex-col gap-8 border-r border-borde bg-superficie px-4 py-5 lg:flex"
      >
        <a
          routerLink="/gemelo"
          aria-label="Gemelo profesional: ir a Mi gemelo"
          class="self-start rounded-lg px-2 focus-visible:ring-4 focus-visible:ring-acento/25 focus-visible:outline-none"
        >
          <app-logo [tamano]="30" />
        </a>
        <nav class="flex flex-col gap-1">
          @for (e of menu; track e.ruta) {
            <a
              [routerLink]="e.ruta"
              routerLinkActive="!bg-seleccion !font-semibold !text-tinta"
              class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-tinta-suave transition hover:bg-fondo hover:text-tinta"
            >
              <lucide-icon [img]="e.icono" [size]="18" />
              {{ e.texto }}
            </a>
          }
        </nav>
        <app-menu-usuario class="mt-auto border-t border-borde pt-3" />
      </aside>

      <!-- Móvil y tableta: barra de arriba con el título pequeño y el avatar -->
      <header
        class="barra-movil sticky top-0 z-30 flex h-[50px] items-center pr-3 pl-5 lg:hidden"
        [class.plegada]="plegada()"
        [class.oculta]="titulo().practica"
      >
        @if (titulo().volver; as v) {
          <a
            class="volver -ml-2 flex h-11 min-w-[88px] shrink-0 pr-2 whitespace-nowrap items-center text-base font-medium text-acento"
            [routerLink]="v[1]"
            queryParamsHandling="preserve"
          >
            <lucide-icon [img]="iconos.ChevronLeft" [size]="24" [strokeWidth]="2.2" />{{ v[0] }}
          </a>
        }
        <span
          class="titulo min-w-0 flex-1 truncate text-center text-base font-semibold"
          [class.pl-11]="!titulo().volver"
          [class.pr-[88px]]="titulo().volver"
          aria-hidden="true"
          >{{ titulo().texto }}</span
        >
        <!-- En las páginas de detalle, como en el prototipo móvil, solo «‹ Volver» -->
        @if (!titulo().volver) {
          <app-menu-usuario [compacto]="true" />
        }
      </header>

      <main
        [class.apilada]="titulo().apilada"
        [class.en-practica]="titulo().practica"
        class="min-w-0 px-5 pb-[calc(96px+env(safe-area-inset-bottom))] sm:px-10 lg:px-14 lg:py-12"
      >
        <div class="mx-auto max-w-[720px] animate-aparecer lg:max-w-7xl">
          <router-outlet />
        </div>
      </main>

      <!-- Móvil y tableta: menú de módulos abajo; en las páginas de detalle, sus acciones -->
      <nav
        [class.en-detalle]="!!titulo().volver"
        [class.oculta]="titulo().practica"
        class="menu-movil fixed inset-x-0 bottom-0 z-40 flex justify-around px-2.5 pt-1.5 pb-[max(6px,env(safe-area-inset-bottom))] lg:hidden"
        aria-label="Módulos"
      >
        @for (e of menu; track e.ruta) {
          <a
            [routerLink]="e.ruta"
            routerLinkActive="activo"
            #enlace="routerLinkActive"
            [attr.aria-label]="e.texto"
            class="flex h-[52px] flex-1 flex-col items-center justify-center gap-1"
          >
            <lucide-icon [img]="e.icono" [size]="24" [strokeWidth]="enlace.isActive ? 2.1 : 1.6" />
            <span class="hidden text-[11px] font-semibold tracking-[-0.01em] md:block">{{
              e.texto
            }}</span>
          </a>
        }
      </nav>
    </div>
  `,
})
export class MarcoApp {
  private readonly router = inject(Router);

  protected readonly menu = [
    { ruta: '/gemelo', icono: Sparkles, texto: 'Mi gemelo' },
    { ruta: '/futuro', icono: Compass, texto: 'Mi futuro' },
    { ruta: '/empleo', icono: Briefcase, texto: 'Empleo' },
    { ruta: '/formacion', icono: GraduationCap, texto: 'Formación' },
    { ruta: '/entrenador', icono: Mic, texto: 'Entrenador' },
  ];

  /** Última pantalla no apilada: a ella vuelven Mi cuenta y Privacidad */
  private anterior: [string, string] = ['Mi gemelo', '/gemelo'];

  protected readonly titulo = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) =>
        this.conVuelta(tituloDe(this.router.routerState.snapshot.root), e.urlAfterRedirects),
      ),
    ),
    {
      initialValue: this.conVuelta(
        tituloDe(this.router.routerState.snapshot.root),
        this.router.url,
      ),
    },
  );

  private conVuelta(t: Titulo, url: string): Titulo {
    if (t.apilada) return { ...t, volver: this.anterior };
    if (!t.volver) this.anterior = [t.texto, url.split(/[?#]/)[0]];
    return t;
  }

  protected readonly iconos = { ChevronLeft };
  protected readonly plegada = signal(false);

  protected alDesplazar(): void {
    this.plegada.set(window.scrollY > PLIEGUE);
  }
}
