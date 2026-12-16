// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clipboard,
  LucideAngularModule,
  MapPin,
  X,
} from 'lucide-angular';
import { catchError, distinctUntilChanged, EMPTY, map, Observable, throwError } from 'rxjs';

import { EmpleoService, OfertaResumen, Ofertas } from '../../nucleo/empleo.service';
import { EsqueletoFilas } from '../../nucleo/ui/esqueletos';
import { conEsqueleto } from '../../nucleo/esqueleto';
import { FilaOferta } from './fila-oferta';
import { PegarOferta } from './pegar-oferta';

/** Filas que se ven al principio y que añade cada «Ver más» */
const PRIMERAS = 5;
const POR_VEZ = 20;

/** Empleo: ofertas abiertas para el destino, de la que más encaja a la que menos, y una
 *  caja para comparar cualquier oferta vista en otro sitio. */
@Component({
  selector: 'app-empleo',
  imports: [EsqueletoFilas, FilaOferta, LucideAngularModule, PegarOferta, RouterLink],
  templateUrl: './empleo.html',
  styleUrls: ['./filtro.css', './empleo.css'],
})
export class EmpleoPagina {
  private readonly servicio = inject(EmpleoService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly iconos = { ArrowRight, Check, ChevronDown, Clipboard, MapPin, X };
  protected readonly comparar = toSignal(this.ruta.fragment.pipe(map((f) => f === 'comparar')), {
    initialValue: false,
  });

  /** undefined: cargando · null: error */
  protected readonly datos = signal<Ofertas | null | undefined>(undefined);
  protected readonly provincia = signal('');
  /** Hoja de provincias del móvil: «Todas» y las que tienen ofertas */
  protected readonly opcionesProvincia = computed(() => ['', ...(this.datos()?.provincias ?? [])]);
  /** Código del curso de Formación por el que se filtra (`?curso=`), o vacío */
  private readonly curso = signal('');
  /** Las del destino en todas las provincias, para la franja */
  protected readonly totalDestino = signal(0);
  /** Ofertas ya recibidas (llegan por páginas) y cuántas se ven */
  private readonly recibidas = signal<OfertaResumen[]>([]);
  private readonly cuantas = signal(PRIMERAS);
  protected readonly cargandoMas = signal(false);

  protected readonly visibles = computed(() => this.recibidas().slice(0, this.cuantas()));
  protected readonly resto = computed(() => (this.datos()?.total ?? 0) - this.visibles().length);
  protected readonly siguientes = computed(() => Math.min(this.resto(), POR_VEZ));

  constructor() {
    // La primera vez, con las siluetas; al cambiar de provincia o quitar el filtro del curso,
    // la lista se sustituye sin más
    let primera = true;
    this.ruta.queryParamMap
      .pipe(
        map((p) => p.get('curso') ?? ''),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((curso) => {
        this.curso.set(curso);
        this.provincia.set('');
        if (primera) conEsqueleto(this.pedir()).subscribe((d) => this.recibir(d));
        else this.cargar();
        primera = false;
      });
  }

  protected cambiarProvincia(valor: string): void {
    this.provincia.set(valor);
    this.cargar();
  }

  protected verMas(): void {
    const quiere = this.cuantas() + POR_VEZ;
    const recibidas = this.recibidas();
    if (quiere <= recibidas.length || recibidas.length >= (this.datos()?.total ?? 0)) {
      this.cuantas.set(quiere);
      return;
    }
    this.cargandoMas.set(true);
    this.pedir(recibidas.length).subscribe({
      next: (d) => {
        this.recibidas.update((xs) => [...xs, ...d.ofertas]);
        this.cuantas.set(quiere);
        this.cargandoMas.set(false);
      },
      error: () => this.cargandoMas.set(false),
    });
  }

  /** Un curso que ya no está en la ruta (la ruta cambia con el gemelo): se quita el filtro */
  private pedir(desde = 0): Observable<Ofertas> {
    return this.servicio.ofertas(this.provincia(), desde, this.curso()).pipe(
      catchError((e: HttpErrorResponse) => {
        if (e.status !== 404 || !this.curso()) return throwError(() => e);
        this.router.navigate(['/empleo'], { replaceUrl: true });
        return EMPTY;
      }),
    );
  }

  private cargar(): void {
    this.pedir().subscribe({
      next: (d) => this.recibir(d),
      error: () => this.datos.set(null),
    });
  }

  private recibir(d: Ofertas | null): void {
    this.datos.set(d);
    if (!d) return;
    if (!this.provincia()) this.totalDestino.set(d.total);
    this.recibidas.set(d.ofertas);
    this.cuantas.set(PRIMERAS);
  }
}
