// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  LoaderCircle,
  Lock,
  LucideAngularModule,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-angular';
import { catchError, Observable, of } from 'rxjs';

import { abrirModal, esMovil } from '../../nucleo/pantalla';
import { mensajeDeError, SesionService } from '../../nucleo/sesion.service';
import { Fortaleza } from '../../nucleo/ui/fortaleza';
import { Ojo } from '../../nucleo/ui/ojo';
import { DialogoBaja } from './dialogo-baja';
import { FichaPerfil } from './ficha-perfil';
import { SinAutorrelleno } from '../../nucleo/ui/sin-autorrelleno';

const MIN_CLAVE = 10;
const DURACION_AVISO = 3500;
const FECHA = new Intl.DateTimeFormat('es', { dateStyle: 'long' });

/** Mi cuenta: datos, seguridad, descarga de los datos y baja. El correo no se puede cambiar. */
@Component({
  selector: 'app-cuenta',
  imports: [
    DialogoBaja,
    FichaPerfil,
    Fortaleza,
    LucideAngularModule,
    Ojo,
    ReactiveFormsModule,
    RouterLink,
    SinAutorrelleno,
  ],
  templateUrl: './cuenta.html',
  styleUrl: './cuenta.css',
})
export class CuentaPagina {
  private readonly sesion = inject(SesionService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly dialogoBaja = viewChild.required(DialogoBaja);
  private readonly ficha = viewChild(FichaPerfil);

  protected readonly iconos = {
    ArrowRight,
    Check,
    ChevronRight,
    Download,
    LoaderCircle,
    Lock,
    ShieldCheck,
    Smartphone,
    Trash2,
    X,
  };
  protected readonly minClave = MIN_CLAVE;
  private readonly hojaClave = viewChild<ElementRef<HTMLDialogElement>>('hojaClave');
  /** Móvil: la hoja de la contraseña está abierta (su contenido solo existe entonces) */
  protected readonly enHojaClave = signal(false);

  /** undefined: cargando · null: error */
  protected readonly cuenta = toSignal(this.sesion.cuenta().pipe(catchError(() => of(null))), {
    initialValue: undefined,
  });
  protected readonly otrasSesiones = linkedSignal(() => this.cuenta()?.otras_sesiones ?? 0);
  protected readonly consentimiento = computed(() => {
    const c = this.cuenta();
    if (!c?.consentimiento_en) return 'Aceptada al crear tu cuenta';
    const fecha = FECHA.format(new Date(c.consentimiento_en));
    return (
      `Aceptada el ${fecha}` +
      (c.consentimiento_version ? ` · versión ${c.consentimiento_version}` : '')
    );
  });

  /** Formulario de cambio de contraseña desplegado */
  protected readonly cambiandoClave = signal(false);
  protected readonly verActual = signal(false);
  protected readonly verNueva = signal(false);
  protected readonly enviando = signal(false);
  protected readonly cerrandoSesiones = signal(false);
  protected readonly error = signal('');
  protected readonly aviso = signal('');
  private reloj?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.reloj));
  }

  protected readonly formClave = this.fb.group({
    actual: ['', Validators.required],
    nueva: ['', [Validators.required, Validators.minLength(MIN_CLAVE)]],
  });

  protected alternarClave(): void {
    this.error.set('');
    if (esMovil()) {
      this.formClave.reset();
      this.verActual.set(false);
      this.verNueva.set(false);
      this.enHojaClave.set(true);
      abrirModal(this.hojaClave()!.nativeElement);
      return;
    }
    this.ficha()?.cancelarNombre();
    this.formClave.reset();
    this.verActual.set(false);
    this.verNueva.set(false);
    this.cambiandoClave.set(!this.cambiandoClave());
  }

  protected guardarClave(): void {
    if (this.formClave.invalid || this.enviando()) return;
    const { actual, nueva } = this.formClave.getRawValue();
    this.enviar(this.sesion.cambiarContrasena(actual, nueva), 'Contraseña cambiada', () =>
      this.otrasSesiones.set(0),
    );
  }

  protected cerrarSesiones(): void {
    this.cerrandoSesiones.set(true);
    this.sesion.cerrarOtrasSesiones().subscribe({
      next: () => {
        this.cerrandoSesiones.set(false);
        this.otrasSesiones.set(0);
        this.avisar('Has cerrado la sesión en tus otros dispositivos');
      },
      error: (e) => {
        this.cerrandoSesiones.set(false);
        this.avisar(mensajeDeError(e));
      },
    });
  }

  protected abrirBaja(): void {
    this.cambiandoClave.set(false);
    this.ficha()?.cancelarNombre();
    this.dialogoBaja().abrir();
  }

  private enviar(peticion: Observable<unknown>, texto: string, despues?: () => void): void {
    this.enviando.set(true);
    this.error.set('');
    peticion.subscribe({
      next: () => {
        this.enviando.set(false);
        this.cambiandoClave.set(false);
        this.hojaClave()?.nativeElement.close();
        despues?.();
        this.avisar(texto);
      },
      error: (e) => {
        this.enviando.set(false);
        this.error.set(mensajeDeError(e));
      },
    });
  }

  protected avisar(texto: string): void {
    clearTimeout(this.reloj);
    this.aviso.set(texto);
    this.reloj = setTimeout(() => this.aviso.set(''), DURACION_AVISO);
  }
}
