// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  GraduationCap,
  Keyboard,
  LucideAngularModule,
  Mic,
  Pencil,
  RotateCcw,
} from 'lucide-angular';
import { forkJoin, map, Observable, timer } from 'rxjs';

import { EntrenadorService, nota, Practica, TipoPractica } from '../../nucleo/entrenador.service';
import { SesionService } from '../../nucleo/sesion.service';
import { mayuscula } from '../../nucleo/texto';
import { Grabadora, MAX_SEGUNDOS, puedeGrabar } from './grabadora';
import { huella, LectorEntrenador } from './lector';
import { MarcaEntrenador } from './marca';
import { MensajeEntrenador } from './mensaje';
import { Puntitos } from './puntitos';
import { enumerar, ResultadoPractica } from './resultado';

/** Mínimo que «piensa» el entrenador antes de hablar: si la respuesta llega al instante, el
 *  mensaje aparecería de golpe */
const PIENSA = 700;
/** Pantalla táctil: Intro hace salto de línea y no se enfoca la caja (abriría el teclado) */
const tactil = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** Barras del dictado: el volumen de los últimos segundos */
const BARRAS = 64;
const TIPOS: TipoPractica[] = ['oferta', 'competencia', 'formacion', 'ingles'];

/**
 * Una práctica del Entrenador. Nueva (`/entrenador/practica/nueva?tipo=…&ref=…`), empieza en
 * la antesala: el gemelo saluda y el usuario decide cuándo empezar. Después, la conversación:
 * el entrenador hace una pregunta, el usuario responde y la siguiente se adapta a su respuesta.
 * Tras la quinta, el entrenador cierra, la valoración se prepara y queda una tarjeta con el
 * resultado. Una práctica terminada se abre directamente en su resultado.
 */
@Component({
  selector: 'app-practica',
  imports: [
    LucideAngularModule,
    MarcaEntrenador,
    MensajeEntrenador,
    Puntitos,
    ResultadoPractica,
    RouterLink,
  ],
  templateUrl: './practica.html',
  styleUrls: ['./practica.css', './chat.css', './antesala.css', './caja.css'],
  host: { '(document:click)': 'alPulsarFuera($event)', '(document:keydown.escape)': 'escape()' },
})
export class PracticaPagina {
  private readonly servicio = inject(EntrenadorService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly sesion = inject(SesionService);
  private readonly lector = inject(LectorEntrenador);
  private readonly anfitrion: ElementRef<HTMLElement> = inject(ElementRef);

  protected readonly iconos = {
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    Check,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Copy,
    GraduationCap,
    Keyboard,
    Mic,
    Pencil,
    RotateCcw,
  };
  protected readonly nota = nota;

  private readonly caja = viewChild<ElementRef<HTMLTextAreaElement>>('caja');

  /** Qué se practica: de la URL (nueva) o de la práctica guardada */
  protected readonly objetivo = signal<{ tipo: TipoPractica; ref: string; titulo: string } | null>(
    null,
  );
  /** undefined: cargando una guardada · null: nueva, aún sin empezar */
  protected readonly practica = signal<Practica | null | undefined>(null);
  protected readonly vista = signal<'chat' | 'resultado'>('chat');
  protected readonly error = signal('');

  /** Esperando al entrenador */
  protected readonly pensando = signal(false);
  /** Lo que el usuario acaba de enviar, a la vista mientras llega la siguiente pregunta */
  protected readonly enviado = signal<string | null>(null);
  /** Turno que se escribe al llegar (índice) */
  protected readonly animar = signal(-1);
  /** El cierre ya se ha escrito: debajo, la tarjeta del resultado */
  protected readonly cierreListo = signal(false);
  protected readonly valorando = signal(false);
  protected readonly errorValoracion = signal(false);

  protected readonly texto = signal('');

  /** Escribir o dictar. Dictando, cada vez que es tu turno el micrófono escucha */
  protected readonly modo = signal<'texto' | 'voz'>('texto');
  protected readonly puedeDictar = puedeGrabar();
  protected readonly grabando = signal(false);
  protected readonly transcribiendo = signal(false);
  protected readonly segundos = signal(0);
  protected readonly barras = signal<number[]>(Array(BARRAS).fill(0));
  protected readonly tiempo = computed(
    () => `${Math.floor(this.segundos() / 60)}:${String(this.segundos() % 60).padStart(2, '0')}`,
  );
  private readonly grabadora = new Grabadora((v) => this.barras.update((b) => [...b.slice(1), v]));
  private relojVoz?: ReturnType<typeof setInterval>;
  protected readonly editando = signal<number | null>(null);
  protected readonly textoEdicion = signal('');
  protected readonly copiado = signal<number | null>(null);
  protected readonly menu = signal(false);
  protected readonly aviso = signal('');
  private relojAviso?: ReturnType<typeof setTimeout>;

  protected readonly titulo = computed(() =>
    mayuscula(this.practica()?.titulo ?? this.objetivo()?.titulo ?? ''),
  );
  /** «Hola, Laura»: el nombre de pila */
  protected readonly nombre = computed(
    () => this.sesion.usuario()?.nombre.trim().split(/\s+/)[0] ?? '',
  );
  protected readonly turnos = computed(() => this.practica()?.turnos ?? []);
  protected readonly respondidas = computed(() => this.practica()?.respondidas ?? 0);
  protected readonly total = computed(() => this.practica()?.total ?? 5);
  /** Respondió a todas: llega el cierre y ya no se puede editar */
  protected readonly acabada = computed(() => this.respondidas() >= this.total());
  protected readonly tuTurno = computed(() => {
    const ultimo = this.turnos().at(-1);
    return !this.pensando() && ultimo?.rol === 'entrenador' && ultimo.n !== null;
  });
  protected readonly ingles = computed(
    () => (this.practica()?.tipo ?? this.objetivo()?.tipo) === 'ingles',
  );
  /** Antesala: «Te haré preguntas como las de una entrevista real para…» */
  protected readonly invitacion = computed(() => {
    const tipo = this.objetivo()?.tipo;
    if (tipo === 'oferta') return 'Te haré preguntas como las de una entrevista real para';
    if (tipo === 'formacion') return 'Vamos a comprobar lo que has aprendido en';
    if (tipo === 'ingles') return 'Vamos a hacer una entrevista en inglés para ver tu nivel de';
    return 'Vamos a ver qué sabes de';
  });
  protected readonly resumenCierre = computed(() => {
    const r = this.practica()?.resultado;
    if (!r) return '';
    if (!r.completa) return 'Valoración parcial';
    if (r.demostradas.length) {
      const n = r.demostradas.length;
      return `${enumerar(r.demostradas.map(mayuscula))} ${n === 1 ? 'pasa a demostrada' : 'pasan a demostradas'}`;
    }
    if (r.nivel_al_gemelo) return `Inglés ${r.nivel_al_gemelo} se añade a tu gemelo`;
    return 'Qué has hecho bien y qué mejorar';
  });

  constructor() {
    this.ruta.paramMap.pipe(takeUntilDestroyed()).subscribe((p) => {
      const id = p.get('id') ?? 'nueva';
      if (id === 'nueva') return this.nueva();
      if (this.practica()?.id === +id) return; // recién creada: ya está aquí
      this.cargar(+id);
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.relojAviso);
      this.guardarBorrador();
      this.cortarVoz();
      this.lector.parar();
    });
    // Dictando: al llegar tu turno, el micrófono se abre solo
    effect(() => {
      const escuchar =
        this.modo() === 'voz' &&
        this.tuTurno() &&
        !this.grabando() &&
        !this.transcribiendo() &&
        this.editando() === null;
      if (escuchar) untracked(() => this.escuchar());
    });
  }

  // -------------------------------------------------------------------------
  // Abrir
  // -------------------------------------------------------------------------

  private nueva(): void {
    const q = this.ruta.snapshot.queryParamMap;
    const tipo = q.get('tipo') as TipoPractica;
    const ref = q.get('ref') ?? '';
    if (!TIPOS.includes(tipo) || !ref) {
      this.router.navigate(['/entrenador'], { replaceUrl: true });
      return;
    }
    const titulo = (history.state?.titulo as string | undefined) ?? '';
    this.objetivo.set({ tipo, ref, titulo });
    this.practica.set(null);
    this.vista.set('chat');
    if (!titulo) this.buscarTitulo(tipo, ref);
  }

  /** Al recargar la antesala se pierde el título que traía la navegación: se busca */
  private buscarTitulo(tipo: TipoPractica, ref: string): void {
    this.servicio.opciones().subscribe({
      next: (o) => {
        const todas = [...o.ofertas, ...o.competencias, ...o.formaciones];
        const x = todas.find((y) => y.tipo === tipo && y.referencia === ref);
        if (x) this.objetivo.update((v) => v && { ...v, titulo: x.titulo });
      },
      error: () => undefined,
    });
  }

  private cargar(id: number): void {
    this.practica.set(undefined);
    this.servicio.practica(id).subscribe({
      next: (p) => {
        this.practica.set(p);
        this.objetivo.set({ tipo: p.tipo, ref: p.referencia, titulo: p.titulo });
        this.cierreListo.set(true);
        this.vista.set(p.estado === 'terminada' ? 'resultado' : 'chat');
        this.texto.set(sessionStorage.getItem(this.claveBorrador(p.id)) ?? '');
        // Cerrada sin valorar (salió mientras se preparaba): se valora ahora
        if (p.estado === 'en_curso' && p.respondidas >= p.total) this.valorar();
        this.alFinal('auto');
      },
      error: () => this.router.navigate(['/entrenador'], { replaceUrl: true }),
    });
  }

  // -------------------------------------------------------------------------
  // Empezar y responder
  // -------------------------------------------------------------------------

  /** «Empecemos» o, con `previa`, «¿Qué me vas a preguntar?». Con `texto`, el usuario ha
   *  escrito algo en la caja antes de empezar. */
  protected empezar(previa: boolean, texto?: string): void {
    const o = this.objetivo();
    if (!o || this.pensando()) return;
    const pregunta = this.ingles() ? 'What are you going to ask me?' : '¿Qué me vas a preguntar?';
    this.esperar(
      this.servicio.empezar(o.tipo, o.ref, previa, texto),
      texto ?? (previa ? pregunta : null),
      (p) => {
        this.router.navigate(['/entrenador/practica', p.id], { replaceUrl: true });
        this.enfocar();
      },
      'No hemos podido preparar la entrevista. Inténtalo de nuevo en un momento.',
    );
  }

  protected enviar(): void {
    const p = this.practica();
    const t = this.texto().trim();
    if (p === null && t && !this.pensando()) {
      // En la antesala: lo escrito empieza la conversación
      this.texto.set('');
      const caja = this.caja()?.nativeElement;
      if (caja) caja.value = '';
      this.ajustar();
      this.empezar(false, t);
      return;
    }
    if (!p || !t || !this.tuTurno()) {
      this.caja()?.nativeElement.focus();
      return;
    }
    this.texto.set('');
    // El valor del textarea se actualiza en el siguiente renderizado: se vacía ya para medirlo
    const caja = this.caja()?.nativeElement;
    if (caja) caja.value = '';
    this.ajustar();
    this.mandar(p, t, false);
  }

  private mandar(p: Practica, t: string, voz: boolean): void {
    this.esperar(
      this.servicio.responder(p.id, t, undefined, voz),
      t,
      () => undefined,
      'No hemos podido enviar tu respuesta. Inténtalo de nuevo.',
      () => {
        // Lo escrito (o lo dictado) vuelve a la caja para reintentarlo
        this.modo.set('texto');
        this.ponerTexto(t);
      },
    );
  }

  /** La conversación sigue desde un mensaje editado: lo de después se descarta */
  protected reenviar(i: number): void {
    const p = this.practica();
    const t = this.textoEdicion().trim();
    if (!p || !t || this.pensando()) return;
    if (t === this.turnos()[i].texto) return this.editando.set(null);
    const antes = p;
    this.editando.set(null);
    this.practica.set({ ...p, turnos: p.turnos.slice(0, i) });
    this.esperar(
      this.servicio.responder(p.id, t, i),
      t,
      () => undefined,
      'No hemos podido enviar tu respuesta. Inténtalo de nuevo.',
      () => this.practica.set(antes),
    );
  }

  /** Muestra lo enviado y al entrenador pensando; al llegar, su mensaje se escribe */
  private esperar(
    peticion: Observable<Practica>,
    enviado: string | null,
    despues: (p: Practica) => void,
    mensajeError: string,
    alFallar?: () => void,
  ): void {
    this.enviado.set(enviado);
    this.pensando.set(true);
    this.alFinal();
    forkJoin([peticion, timer(PIENSA)])
      .pipe(map(([p]) => p))
      .subscribe({
        next: (p) => {
          this.enviado.set(null);
          this.pensando.set(false);
          this.cierreListo.set(false);
          this.animar.set(p.turnos.length - 1);
          this.practica.set(p);
          despues(p);
          this.alFinal();
          if (p.respondidas >= p.total) this.valorar();
        },
        error: () => {
          this.enviado.set(null);
          this.pensando.set(false);
          alFallar?.();
          this.avisar(mensajeError);
        },
      });
  }

  /** El mensaje `i` del entrenador en voz alta */
  protected urlVoz(i: number, texto: string): string | null {
    const p = this.practica();
    return p ? `/api/entrenador/practicas/${p.id}/turnos/${i}/voz?v=${huella(texto)}` : null;
  }

  /** Un mensaje del entrenador ha terminado de escribirse. Si era el cierre, aparece la
   *  tarjeta del resultado: se baja para que se vea */
  protected alEscribirse(): void {
    this.cierreListo.set(true);
    if (this.acabada()) this.alFinal();
  }

  /** Tras la quinta respuesta (o al terminar antes): la valoración tarda unos segundos */
  protected valorar(verlo = false): void {
    const p = this.practica();
    if (!p || this.valorando()) return;
    this.valorando.set(true);
    this.errorValoracion.set(false);
    this.servicio.terminar(p.id).subscribe({
      next: (r) => {
        this.valorando.set(false);
        this.practica.set(r);
        if (this.vista() === 'chat') this.alFinal();
        sessionStorage.removeItem(this.claveBorrador(r.id));
        if (verlo) this.verResultado();
      },
      error: () => {
        this.valorando.set(false);
        this.errorValoracion.set(true);
        if (verlo) this.avisar('No hemos podido preparar tu valoración. Inténtalo de nuevo.');
      },
    });
  }

  protected verResultado(): void {
    this.vista.set('resultado');
    scrollTo({ top: 0 });
  }

  protected votar(i: number, voto: 'si' | 'no' | null): void {
    const p = this.practica();
    if (!p) return;
    const turnos = p.turnos.map((t, k) => (k === i ? { ...t, voto } : t));
    this.practica.set({ ...p, turnos });
    this.servicio.votar(p.id, i, voto).subscribe({ error: () => undefined });
  }

  protected copiar(i: number): void {
    navigator.clipboard?.writeText(this.turnos()[i].texto).then(
      () => {
        this.copiado.set(i);
        setTimeout(() => this.copiado.set(null), 1600);
      },
      () => this.avisar('No hemos podido copiar el texto.'),
    );
  }

  protected editar(i: number): void {
    this.editando.set(i);
    this.textoEdicion.set(this.turnos()[i].texto);
    afterNextRender(
      () => {
        const a =
          this.anfitrion.nativeElement.querySelector<HTMLTextAreaElement>('.editor textarea');
        if (!a) return;
        this.ajustarA(a);
        a.focus({ preventScroll: true });
        a.setSelectionRange(a.value.length, a.value.length);
      },
      { injector: this.injector },
    );
  }

  /** Tras su último mensaje, «la conversación seguirá desde aquí» no hace falta decirlo */
  protected esUltimoTuyo(i: number): boolean {
    return !this.turnos().some((t, k) => k > i && t.rol === 'usuario');
  }

  protected puedeEditar(i: number): boolean {
    const t = this.turnos()[i];
    return !t.previo && !this.acabada() && this.practica()?.estado !== 'terminada';
  }

  // -------------------------------------------------------------------------
  // Dictar: grabas, se transcribe en el servidor y el audio se descarta
  // -------------------------------------------------------------------------

  /** El micrófono de la caja y «Prefiero hablar». En la antesala, empieza la entrevista */
  protected dictar(): void {
    if (!this.puedeDictar) return;
    this.modo.set('voz');
    if (this.practica() === null && !this.pensando()) this.empezar(false);
  }

  private async escuchar(): Promise<void> {
    this.grabando.set(true);
    this.segundos.set(0);
    this.barras.set(Array(BARRAS).fill(0));
    try {
      await this.grabadora.empezar();
    } catch {
      this.grabando.set(false);
      this.modo.set('texto');
      this.avisar('No tenemos permiso para usar el micrófono. Puedes escribir tu respuesta.');
      return;
    }
    if (!this.grabando()) return this.grabadora.cancelar(); // se fue mientras pedía permiso
    this.relojVoz = setInterval(() => {
      this.segundos.update((s) => s + 1);
      if (this.segundos() >= MAX_SEGUNDOS) this.aTexto();
    }, 1000);
  }

  private parar(): Promise<Blob> {
    clearInterval(this.relojVoz);
    this.grabando.set(false);
    this.barras.set(Array(BARRAS).fill(0));
    return this.grabadora.parar();
  }

  /** Enviar lo dictado: se transcribe y se manda como respuesta */
  protected async enviarVoz(): Promise<void> {
    const p = this.practica();
    if (!p || !this.grabando()) return;
    const audio = await this.parar();
    this.transcribiendo.set(true);
    this.enviado.set('');
    this.alFinal();
    this.servicio.transcribir(p.id, audio).subscribe({
      next: (t) => {
        this.transcribiendo.set(false);
        this.mandar(p, t, true);
      },
      error: (e: { status?: number }) => {
        this.transcribiendo.set(false);
        this.enviado.set(null);
        this.modo.set('texto');
        this.avisar(
          e.status === 422
            ? 'No te hemos oído bien. Prueba otra vez o escribe tu respuesta.'
            : 'No hemos podido pasar tu voz a texto. Inténtalo de nuevo o escribe tu respuesta.',
        );
      },
    });
  }

  /** Volver a escribir: lo que llevabas dicho pasa a la caja, por si quieres corregirlo */
  protected async aTexto(): Promise<void> {
    const p = this.practica();
    const dicho = this.grabando() && this.segundos() >= 1;
    const audio = await this.parar();
    this.modo.set('texto');
    this.enfocar();
    if (!p || !dicho) return;
    this.transcribiendo.set(true);
    this.servicio.transcribir(p.id, audio).subscribe({
      next: (t) => {
        this.transcribiendo.set(false);
        this.ponerTexto([this.texto().trim(), t].filter(Boolean).join(' '));
      },
      error: () => {
        this.transcribiendo.set(false);
        this.avisar('No te hemos oído bien. Puedes escribir tu respuesta.');
      },
    });
  }

  private cortarVoz(): void {
    clearInterval(this.relojVoz);
    this.grabando.set(false);
    this.grabadora.cancelar();
  }

  private ponerTexto(t: string): void {
    this.texto.set(t);
    const caja = this.caja()?.nativeElement;
    if (caja) caja.value = t;
    afterNextRender(() => this.ajustar(), { injector: this.injector });
  }

  // -------------------------------------------------------------------------
  // Menú del título
  // -------------------------------------------------------------------------

  protected empezarDeNuevo(): void {
    const o = this.objetivo();
    this.menu.set(false);
    if (!o) return;
    const p = this.practica();
    if (p) sessionStorage.removeItem(this.claveBorrador(p.id));
    this.cortarVoz();
    this.modo.set('texto');
    this.practica.set(null);
    this.texto.set('');
    this.vista.set('chat');
    this.router.navigate(['/entrenador/practica', 'nueva'], {
      queryParams: { tipo: o.tipo, ref: o.ref },
      state: { titulo: o.titulo },
    });
  }

  protected terminarYa(): void {
    this.menu.set(false);
    if (!this.respondidas()) {
      this.avisar('Responde al menos a una pregunta.');
      return;
    }
    if (this.practica()?.estado === 'terminada') return this.verResultado();
    this.valorar(true);
  }

  /** Desde una valoración parcial: vuelve a la conversación, a la pregunta en la que iba */
  protected seguir(): void {
    this.menu.set(false);
    this.vista.set('chat');
    this.cierreListo.set(true);
    this.alFinal('auto');
    this.enfocar();
  }

  // -------------------------------------------------------------------------
  // Caja de respuesta
  // -------------------------------------------------------------------------

  protected alEscribir(e: Event): void {
    this.texto.set((e.target as HTMLTextAreaElement).value);
    this.ajustar();
  }

  /** Intro envía (Mayúsculas + Intro, salto de línea); en el móvil, Intro es salto de línea */
  protected alPulsarTecla(e: KeyboardEvent, enviar: () => void): void {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    if (tactil()) return;
    e.preventDefault();
    enviar();
  }

  protected ajustar(): void {
    const a = this.caja()?.nativeElement;
    if (a) this.ajustarA(a, 180);
  }

  protected ajustarA(a: HTMLTextAreaElement, maximo = 240): void {
    a.style.height = 'auto';
    a.style.height = `${Math.min(a.scrollHeight, maximo)}px`;
  }

  private enfocar(): void {
    afterNextRender(
      () => {
        if (!tactil()) {
          this.caja()?.nativeElement.focus({ preventScroll: true });
        }
      },
      { injector: this.injector },
    );
  }

  private alFinal(comportamiento: ScrollBehavior = 'smooth'): void {
    afterNextRender(
      () => scrollTo({ top: document.documentElement.scrollHeight, behavior: comportamiento }),
      { injector: this.injector },
    );
  }

  protected avisar(texto: string): void {
    this.aviso.set(texto);
    clearTimeout(this.relojAviso);
    this.relojAviso = setTimeout(() => this.aviso.set(''), 3200);
  }

  protected alPulsarFuera(e: MouseEvent): void {
    if (this.menu() && !(e.target as HTMLElement).closest('.salida')) this.menu.set(false);
  }

  protected escape(): void {
    if (this.menu()) this.menu.set(false);
    else if (this.editando() !== null) this.editando.set(null);
  }

  /** Salir no pierde lo que estabas escribiendo */
  private guardarBorrador(): void {
    const p = this.practica();
    if (!p || p.estado === 'terminada') return;
    const clave = this.claveBorrador(p.id);
    if (this.texto().trim()) sessionStorage.setItem(clave, this.texto());
    else sessionStorage.removeItem(clave);
  }

  private claveBorrador(id: number): string {
    return `entrenador-borrador-${id}`;
  }
}
