// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Check,
  ChevronRight,
  FileUp,
  Flag,
  LucideAngularModule,
  MessageCircle,
  Mountain,
  Sparkles,
} from 'lucide-angular';
import { forkJoin } from 'rxjs';

import { conEsqueleto } from '../../nucleo/esqueleto';
import { GemeloService } from '../../nucleo/gemelo.service';
import { SesionService } from '../../nucleo/sesion.service';
import { Accesos } from '../../nucleo/ui/accesos';
import { Avatar } from '../../nucleo/ui/avatar';
import {
  aniosExperiencia,
  EstadoGemelo,
  haceCuanto,
  IconoLogro,
  logros,
  porAlcance,
  puestoActual,
  tareas,
} from './panel';
import { ActualizarCv, CvAplicado } from './actualizar-cv';
import { EsqueletoGemelo } from './esqueleto';
import { TodasCompetencias } from './todas';
import { Trayectoria } from './trayectoria';

const ICONOS_LOGRO = {
  creado: Sparkles,
  destino: Flag,
  evidencia: BadgeCheck,
  entrevista: MessageCircle,
  cinco: Award,
  meta: Mountain,
} satisfies Record<IconoLogro, unknown>;

/** Panel «Mi gemelo»: punto de encuentro de la aplicación. */
@Component({
  selector: 'app-gemelo',
  imports: [
    Accesos,
    ActualizarCv,
    Avatar,
    EsqueletoGemelo,
    LucideAngularModule,
    NgTemplateOutlet,
    RouterLink,
    TodasCompetencias,
    Trayectoria,
  ],
  templateUrl: './gemelo.html',
  styleUrl: './gemelo.css',
})
export class GemeloPagina {
  private readonly sesion = inject(SesionService);
  private readonly gemelo = inject(GemeloService);

  protected readonly iconos = { ArrowRight, Check, ChevronRight, FileUp };
  protected readonly iconosLogro = ICONOS_LOGRO;

  /** undefined: cargando · null: error */
  protected readonly datos = toSignal(
    conEsqueleto(
      forkJoin({ resumen: this.gemelo.resumen(), competencias: this.gemelo.competencias() }),
    ),
    { initialValue: undefined },
  );

  /** Aviso que deja otra pantalla al traer aquí (por ejemplo, «Contraseña cambiada») */
  protected readonly aviso = signal<string>(history.state?.aviso ?? '');

  constructor() {
    const reloj = setTimeout(() => this.aviso.set(''), 3500);
    inject(DestroyRef).onDestroy(() => clearTimeout(reloj));
  }

  private readonly hoy = new Date();
  protected readonly nombre = computed(() => this.sesion.usuario()?.nombre ?? '');
  protected readonly avatar = computed(() => this.sesion.usuario()?.avatar);
  // Editables: «Actualizar CV» y «Ver todas» los cambian sin recargar la página
  protected readonly perfil = linkedSignal(() => this.datos()?.resumen.perfil ?? null);
  private readonly actualizadoEn = linkedSignal(() => this.datos()?.resumen.actualizado_en);
  protected readonly competencias = linkedSignal(() => this.datos()?.competencias ?? []);
  protected readonly destino = computed(() => this.datos()?.resumen.destino ?? null);
  /** Un tramo por competencia del destino; los cubiertos, primero */
  protected readonly tramos = computed(() => {
    const d = this.destino();
    return d ? Array.from({ length: d.tiene + d.faltan }, (_, i) => i < d.tiene) : [];
  });
  protected readonly quedan = computed(() => {
    const n = this.destino()?.faltan ?? 0;
    return !n
      ? 'Tienes todas las que pide'
      : n === 1
        ? 'Te falta una para llegar'
        : `Te faltan ${n} para llegar`;
  });

  /** Puesto · años de experiencia · inglés */
  protected readonly datosPerfil = computed(() => {
    const p = this.perfil();
    if (!p) return [];
    const anios = aniosExperiencia(p.experiencias, this.hoy.getFullYear());
    return [
      puestoActual(p.experiencias)?.puesto,
      anios ? `${anios} ${anios === 1 ? 'año' : 'años'} de experiencia` : undefined,
      p.nivel_ingles ? `Inglés ${p.nivel_ingles}` : undefined,
    ].filter((d): d is string => !!d);
  });

  /** Móvil: «Administrativa contable · 8 años», en una línea (prototipo móvil) */
  protected readonly perfilCorto = computed(() => {
    const p = this.perfil();
    if (!p) return '';
    const anios = aniosExperiencia(p.experiencias, this.hoy.getFullYear());
    return [
      puestoActual(p.experiencias)?.puesto,
      anios ? `${anios} ${anios === 1 ? 'año' : 'años'}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });

  protected readonly actualizado = computed(() => {
    const fecha = this.actualizadoEn();
    return fecha ? haceCuanto(new Date(fecha), this.hoy) : undefined;
  });

  protected readonly columnas = computed(() => porAlcance(this.competencias()));
  protected readonly demostradas = computed(
    () => this.competencias().filter((c) => c.demostrada).length,
  );
  /** «Inglés, Excel y 2 más»: las demostradas, para el resumen del móvil. */
  protected readonly resumenDemostradas = computed(() => {
    const d = this.competencias()
      .filter((c) => c.demostrada)
      .map((c) => c.titulo.charAt(0).toUpperCase() + c.titulo.slice(1));
    if (!d.length) return 'Demuéstralas en el Entrenador';
    return d.length <= 2 ? d.join(' y ') : `${d.slice(0, 2).join(', ')} y ${d.length - 2} más`;
  });

  private readonly estado = computed<EstadoGemelo>(() => ({
    // El gemelo está creado cuando hay un CV analizado, que siempre deja su trayectoria
    // (las competencias solas pueden venir de añadirlas a mano o de un CV antiguo)
    conCv: !!this.perfil(),
    conDestino: !!this.destino(),
    demostradas: this.demostradas(),
    entrevistas: 0,
  }));
  protected readonly tareas = computed(() => tareas(this.estado()));
  protected readonly hechas = computed(() => this.tareas().filter((t) => t.hecha).length);
  protected readonly siguiente = computed(() => this.tareas().find((t) => !t.hecha));
  protected readonly logros = computed(() => logros(this.estado()));
  protected readonly conseguidos = computed(() => this.logros().filter((l) => l.conseguido));

  protected alAplicarCv(cv: CvAplicado): void {
    this.perfil.set(cv.perfil);
    this.competencias.set(cv.competencias);
    this.actualizadoEn.set(new Date().toISOString());
  }

  /** Marcas de la barra: una por competencia o, si son muchas, una barra continua */
  protected marcas(total: number): number[] {
    return Array.from({ length: total <= 12 ? total : 0 }, (_, i) => i);
  }
}
