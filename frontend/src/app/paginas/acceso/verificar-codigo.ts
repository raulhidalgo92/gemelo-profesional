// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LoaderCircle, LucideAngularModule } from 'lucide-angular';

import { SesionService, codigoDeError, mensajeDeError } from '../../nucleo/sesion.service';
import { CodigoOtp } from '../../nucleo/ui/codigo-otp';
import { AyudaCodigo } from './ayuda-codigo';

const ESPERA_REENVIO = 60;

/** Registro, paso 2: el código de 6 cifras que llega por correo. */
@Component({
  selector: 'app-verificar-codigo',
  imports: [AyudaCodigo, CodigoOtp, RouterLink, LucideAngularModule],
  template: `
    <div class="mb-8">
      <h1 class="titulo-acceso">Revisa tu correo</h1>
      <p class="mt-2 text-tinta-suave">Escribe el código que te hemos enviado a</p>
      <p class="mt-1 flex flex-wrap items-baseline gap-x-3">
        <span class="min-w-0 font-medium [overflow-wrap:anywhere] text-tinta">{{ email() }}</span>
        <a routerLink="/registro" class="enlace text-sm" aria-label="Cambiar el correo">Cambiar</a>
      </p>
    </div>

    <app-codigo-otp
      [deshabilitado]="comprobando()"
      [error]="fallo()"
      (completo)="comprobar($event)"
    />

    <div class="mt-4 min-h-6 text-sm" aria-live="polite">
      @if (comprobando()) {
        <span class="inline-flex items-center gap-2 text-tinta-suave">
          <lucide-icon [img]="iconos.LoaderCircle" [size]="16" class="animate-spin" />
          Comprobando…
        </span>
      } @else if (mensaje()) {
        <span [class]="mensajeOk() ? 'text-ok' : 'text-error'">{{ mensaje() }}</span>
      } @else {
        <span class="text-tinta-tenue">El código caduca en 15 minutos.</span>
      }
    </div>

    <app-ayuda-codigo [segundos]="segundos()" (reenviar)="reenviar()" />
  `,
})
export class VerificarCodigoPagina implements OnInit {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly iconos = { LoaderCircle };
  protected readonly email = this.sesion.emailPendiente;
  protected readonly comprobando = signal(false);
  protected readonly fallo = signal(false);
  protected readonly mensaje = signal('');
  protected readonly mensajeOk = signal(false);
  protected readonly segundos = signal(ESPERA_REENVIO);
  protected readonly puedeReenviar = computed(() => this.segundos() === 0);

  ngOnInit(): void {
    if (!this.email()) {
      this.router.navigateByUrl('/registro');
      return;
    }
    const temporizador = setInterval(() => this.segundos.update((s) => Math.max(0, s - 1)), 1000);
    this.destroyRef.onDestroy(() => clearInterval(temporizador));
  }

  protected comprobar(codigo: string): void {
    this.comprobando.set(true);
    this.fallo.set(false);
    this.mensaje.set('');
    this.sesion.verificarCodigo(this.email(), codigo).subscribe({
      next: () => this.router.navigateByUrl('/bienvenida'),
      error: (e) => {
        this.comprobando.set(false);
        this.mensajeOk.set(false);
        this.mensaje.set(mensajeDeError(e));
        // Se fuerza el cambio para que vuelva a temblar aunque ya hubiera fallado antes
        queueMicrotask(() => this.fallo.set(true));
      },
    });
  }

  protected reenviar(): void {
    this.sesion.reenviar(this.email()).subscribe({
      next: () => {
        this.segundos.set(ESPERA_REENVIO);
        this.mensajeOk.set(true);
        this.mensaje.set('Te hemos enviado un código nuevo.');
      },
      error: (e) => {
        this.mensajeOk.set(false);
        this.mensaje.set(mensajeDeError(e));
        if (codigoDeError(e) === 'espera') {
          const espera = Number(e.headers?.get('Retry-After')) || ESPERA_REENVIO;
          this.segundos.set(espera);
        }
      },
    });
  }
}
