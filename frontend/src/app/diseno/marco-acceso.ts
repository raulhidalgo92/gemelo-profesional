// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRouteSnapshot,
  NavigationEnd,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { ChevronLeft, LucideAngularModule } from 'lucide-angular';
import { filter, map } from 'rxjs';

import { Logo } from '../nucleo/ui/logo';
import { BannerPuntos } from './banner-puntos';

function atrasDe(ruta: ActivatedRouteSnapshot): [string, string] | null {
  let r = ruta;
  while (r.firstChild) r = r.firstChild;
  return (r.data['atras'] as [string, string] | undefined) ?? null;
}

/** Marco de las pantallas de acceso: la tarjeta de puntos a la izquierda y formulario a la derecha. */
@Component({
  selector: 'app-marco-acceso',
  imports: [BannerPuntos, RouterOutlet, RouterLink, Logo, LucideAngularModule],
  template: `
    <div class="grid min-h-dvh lg:grid-cols-[round(47.17%,1px)_minmax(0,1fr)]">
      <app-banner-puntos />

      <main class="acceso flex min-w-0 flex-col px-6 py-8 sm:px-10">
        @if (atras(); as a) {
          <a
            [routerLink]="a[1]"
            class="-ml-2 hidden h-8 w-max items-center gap-0.5 text-base font-medium text-acento max-sm:flex"
          >
            <lucide-icon [img]="iconos.ChevronLeft" [size]="22" [strokeWidth]="2.2" />{{ a[0] }}
          </a>
        }
        <a
          routerLink="/"
          aria-label="Gemelo profesional: ir a la portada"
          class="flex self-start rounded-lg focus-visible:ring-4 focus-visible:ring-acento/25 focus-visible:outline-none lg:hidden"
          [class.max-sm:hidden]="!!atras()"
        >
          <app-logo />
        </a>
        <div class="flex flex-1 items-center justify-center py-10">
          <div class="w-full max-w-[420px] animate-aparecer">
            <router-outlet />
          </div>
        </div>
      </main>
    </div>
  `,
})
export class MarcoAcceso {
  private readonly router = inject(Router);
  protected readonly iconos = { ChevronLeft };

  /** Móvil: a dónde vuelve «‹» en las pantallas que lo llevan (recuperar, códigos) */
  protected readonly atras = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => atrasDe(this.router.routerState.snapshot.root)),
    ),
    { initialValue: atrasDe(this.router.routerState.snapshot.root) },
  );
}
