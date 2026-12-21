// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';

import { SesionService } from '../../nucleo/sesion.service';
import { Logo } from '../../nucleo/ui/logo';
import { crearEfectos } from '../../nucleo/ui/efectos';

/** Apartados de la portada a los que lleva el menú (por su id) */
export const APARTADOS = [
  { id: 'modulos', nombre: 'Cómo funciona' },
  { id: 'datos', nombre: 'Datos' },
  { id: 'privacidad', nombre: 'Privacidad' },
];

/** Clic en un enlace a un apartado; id vacío: el principio */
export interface IrA {
  evento: MouseEvent;
  id: string;
}

/** Cabecera de las páginas públicas: marca, apartados de la portada y acceso. */
@Component({
  selector: 'app-cabecera',
  imports: [Logo, RouterLink],
  template: `
    <header class="cab" [class.fija]="fija()">
      <div class="cont">
        <a
          class="marca"
          href="/"
          aria-label="Gemelo profesional, inicio"
          (click)="pulsar($event, '')"
        >
          <app-logo />
        </a>
        @if (sesion.conSesion()) {
          <!-- Cuenta activada con la bienvenida a medias -->
          <div class="acc"><a class="bt p" routerLink="/bienvenida">Continuar</a></div>
        } @else {
          <nav aria-label="Secciones">
            @for (a of apartados; track a.id) {
              <a
                [href]="'/#' + a.id"
                [class.aqui]="actual() === a.id"
                [attr.aria-current]="actual() === a.id ? 'true' : null"
                (click)="pulsar($event, a.id)"
                >{{ a.nombre }}</a
              >
            }
          </nav>
          <div class="acc">
            <a class="ent" routerLink="/entrar">Entrar</a>
            <a class="bt p" routerLink="/registro"
              ><span class="lar">Crear mi gemelo</span><span class="cor">Empezar</span></a
            >
          </div>
        }
      </div>
    </header>
  `,
  styleUrls: ['./comun.css', './cabecera.css'],
})
export class Cabecera {
  /** En la portada, los apartados están en la misma página y es ella quien se desplaza */
  readonly enPortada = input(false);
  /** Apartado resaltado en el menú */
  readonly actual = input<string | null>(null);
  readonly ir = output<IrA>();

  protected readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  protected readonly apartados = APARTADOS;
  /** Se vuelve opaca al empezar a bajar */
  protected readonly fija = signal(false);

  constructor() {
    this.pintarBarraDelNavegador();
    const efectos = crearEfectos();
    afterNextRender(() => {
      const mirar = () => this.fija.set(scrollY > 30);
      mirar();
      efectos.escuchar(window, 'scroll', mirar, { passive: true });
    });
  }

  protected pulsar(evento: MouseEvent, id: string): void {
    if (evento.metaKey || evento.ctrlKey || evento.shiftKey) return;
    evento.preventDefault();
    if (this.enPortada()) this.ir.emit({ evento, id });
    else void this.router.navigateByUrl(id ? `/#${id}` : '/');
  }

  /** En el móvil, la barra del navegador toma el color de la página: aquí, blanco. */
  private pintarBarraDelNavegador(): void {
    const meta = inject(Meta);
    const etiqueta = inject(DOCUMENT).querySelector<HTMLMetaElement>('meta[name=theme-color]');
    if (!etiqueta) return;
    const color = etiqueta.content;
    meta.updateTag({ name: 'theme-color', content: '#ffffff' });
    inject(DestroyRef).onDestroy(() => meta.updateTag({ name: 'theme-color', content: color }));
  }
}
