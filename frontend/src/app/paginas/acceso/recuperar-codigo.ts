// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LoaderCircle, LucideAngularModule } from 'lucide-angular';

import { mensajeDeError, SesionService, Usuario } from '../../nucleo/sesion.service';
import { CodigoOtp } from '../../nucleo/ui/codigo-otp';
import { NuevaContrasena } from '../../nucleo/ui/nueva-contrasena';
import { AyudaCodigo } from './ayuda-codigo';

const ESPERA_REENVIO = 60;
const MIN_CLAVE = 10;

/** Tras cambiar la contraseña se entra directamente, con un aviso en el panel. */
export function entrarTrasCambiar(router: Router, usuario: Usuario): void {
  router.navigateByUrl(usuario.bienvenida_pendiente ? '/bienvenida' : '/gemelo', {
    replaceUrl: true,
    state: { aviso: 'Contraseña cambiada' },
  });
}

/** Contraseña olvidada, paso 2: el código del correo y la contraseña nueva. */
@Component({
  selector: 'app-recuperar-codigo',
  imports: [AyudaCodigo, CodigoOtp, LucideAngularModule, NuevaContrasena, RouterLink],
  template: `
    <div class="mb-8">
      <h1 class="titulo-acceso">Revisa tu correo</h1>
      <p class="mt-2 text-tinta-suave">
        Si hay una cuenta con este correo, te hemos enviado un código.
      </p>
      <p class="mt-1 flex flex-wrap items-baseline gap-x-3">
        <span class="min-w-0 font-medium [overflow-wrap:anywhere] text-tinta">{{ email() }}</span>
        <a routerLink="/recuperar" class="enlace text-sm" aria-label="Cambiar el correo">Cambiar</a>
      </p>
    </div>

    <form (submit)="$event.preventDefault(); cambiar()" novalidate class="space-y-6">
      <div>
        <app-codigo-otp
          [deshabilitado]="enviando()"
          [error]="fallo()"
          (completo)="codigo.set($event)"
        />
        <p class="mt-4 text-sm text-tinta-tenue">El código caduca en 15 minutos.</p>
      </div>
      <div>
        <app-nueva-contrasena [(valor)]="contrasena" />
      </div>
      @if (error()) {
        <p class="rounded-xl bg-error/8 px-4 py-3 text-sm text-error" role="alert">{{ error() }}</p>
      } @else if (aviso()) {
        <p class="text-sm text-ok" role="status">{{ aviso() }}</p>
      }
      <button type="submit" class="boton-primario w-full" [disabled]="!listo() || enviando()">
        @if (enviando()) {
          <lucide-icon [img]="iconos.LoaderCircle" [size]="18" class="animate-spin" />
        }
        Cambiar contraseña
      </button>
    </form>

    <app-ayuda-codigo [segundos]="segundos()" (reenviar)="reenviar()" />
  `,
})
export class RecuperarCodigoPagina implements OnInit {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly iconos = { LoaderCircle };
  protected readonly email = this.sesion.emailPendiente;
  protected readonly codigo = signal('');
  protected readonly contrasena = signal('');
  protected readonly listo = computed(
    () => this.codigo().length === 6 && this.contrasena().length >= MIN_CLAVE,
  );
  protected readonly enviando = signal(false);
  protected readonly fallo = signal(false);
  protected readonly error = signal('');
  protected readonly aviso = signal('');
  protected readonly segundos = signal(ESPERA_REENVIO);

  ngOnInit(): void {
    if (!this.email()) {
      this.router.navigateByUrl('/recuperar');
      return;
    }
    const temporizador = setInterval(() => this.segundos.update((s) => Math.max(0, s - 1)), 1000);
    this.destroyRef.onDestroy(() => clearInterval(temporizador));
  }

  protected cambiar(): void {
    if (!this.listo()) return;
    this.enviando.set(true);
    this.fallo.set(false);
    this.error.set('');
    this.sesion
      .restablecer({ email: this.email(), codigo: this.codigo(), contrasena: this.contrasena() })
      .subscribe({
        next: (u) => entrarTrasCambiar(this.router, u),
        error: (e) => {
          this.enviando.set(false);
          this.error.set(mensajeDeError(e));
          // Se fuerza el cambio para que vuelva a temblar aunque ya hubiera fallado antes
          queueMicrotask(() => this.fallo.set(true));
        },
      });
  }

  protected reenviar(): void {
    this.sesion.recuperar(this.email()).subscribe({
      next: () => {
        this.segundos.set(ESPERA_REENVIO);
        this.error.set('');
        this.aviso.set('Si la cuenta existe, te hemos enviado un código nuevo.');
      },
      error: (e) => this.error.set(mensajeDeError(e)),
    });
  }
}
