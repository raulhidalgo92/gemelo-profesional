// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Practica } from '../../nucleo/entrenador.service';

/** La voz sale hacia el servidor en PCM de 16 bits, mono, a 16 kHz; la del entrenador
 *  llega igual pero a 24 kHz */
const ENTRADA = 16000;
const SALIDA = 24000;
/** Trozos de voz de 100 ms */
const TROZO = ENTRADA / 10;
/** Lo que se guarda de antes de detectar la voz, para no comerse el principio */
const ANTES = (ENTRADA * 3) / 10;
/** Una respuesta hablada no puede pasar de dos minutos */
const MAX_HABLA = ENTRADA * 120;

export type EstadoVivo = 'conecta' | 'escucha' | 'piensa' | 'habla' | 'mudo';

export const puedeConversar = (): boolean =>
  typeof WebSocket !== 'undefined' &&
  typeof AudioWorkletNode !== 'undefined' &&
  !!navigator.mediaDevices?.getUserMedia;

/** Pasa audio del micrófono (a la frecuencia del navegador) a PCM de 16 bits a 16 kHz */
export function aPcm16(muestras: Float32Array, frecuencia: number): Int16Array {
  const paso = frecuencia / ENTRADA;
  const n = Math.floor(muestras.length / paso);
  const pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    // Media de las muestras que caen en cada una de salida (filtra lo que no cabe a 16 kHz)
    const desde = Math.floor(i * paso);
    const hasta = Math.max(desde + 1, Math.floor((i + 1) * paso));
    let suma = 0;
    for (let k = desde; k < hasta; k++) suma += muestras[k];
    const v = Math.max(-1, Math.min(1, suma / (hasta - desde)));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return pcm;
}

/**
 * Detecta cuándo empiezas y terminas de hablar a partir del volumen de cada trozo de 20 ms.
 * El umbral se adapta al ruido de fondo; mientras habla el entrenador se exige más volumen,
 * para que su voz (si se cuela por el micrófono) no cuente como tuya.
 */
export class Detector {
  private fondo = 0.006;
  private seguidos = 0;
  private silencio = 0;
  hablando = false;

  constructor(
    /** Trozos seguidos con voz para empezar (6 × 20 ms) */
    private readonly paraEmpezar = 6,
    /** Trozos seguidos de silencio para terminar (45 × 20 ms) */
    private readonly paraTerminar = 45,
    /** Para cortar al entrenador hace falta hablar más rato (15 × 20 ms): su voz por el
     *  altavoz o un ruido suelto no deben cortarle */
    private readonly paraCortar = 15,
  ) {}

  /** Devuelve 'empieza' o 'termina' cuando cambia, o null */
  oir(rms: number, entrenadorHablando: boolean): 'empieza' | 'termina' | null {
    const umbral = Math.max(0.012, this.fondo * 3) * (entrenadorHablando ? 3.5 : 1);
    const voz = rms > umbral;
    // El ruido de fondo se aprende en silencio (no con la voz del entrenador colándose)
    if (!voz && !this.hablando && !entrenadorHablando) this.fondo = this.fondo * 0.95 + rms * 0.05;
    if (!this.hablando) {
      this.seguidos = voz ? this.seguidos + 1 : 0;
      if (this.seguidos >= (entrenadorHablando ? this.paraCortar : this.paraEmpezar)) {
        this.hablando = true;
        this.silencio = 0;
        return 'empieza';
      }
      return null;
    }
    this.silencio = voz ? 0 : this.silencio + 1;
    if (this.silencio >= this.paraTerminar) {
      this.hablando = false;
      this.seguidos = 0;
      return 'termina';
    }
    return null;
  }

  reiniciar(): void {
    this.hablando = false;
    this.seguidos = this.silencio = 0;
  }
}

/** Lo que la conversación cuenta a la página */
export interface AvisosVivo {
  estado(e: EstadoVivo): void;
  volumen(v: number): void;
  /** Lo que se va oyendo de tu respuesta y diciendo el entrenador */
  oigo(texto: string): void;
  digo(texto: string): void;
  /** Se ha cerrado un intercambio: la práctica con los turnos nuevos */
  practica(p: Practica): void;
  /** Terminada: la entrevista ha acabado (`fin`) o no se ha podido seguir (código) */
  cerrada(motivo: 'fin' | 'permiso' | number): void;
}

// El procesador recibe el micrófono en trozos de 128 muestras y los pasa tal cual
const PROCESADOR = `registerProcessor('microfono', class extends AudioWorkletProcessor {
  process(entradas) { const c = entradas[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; }
});`;

/**
 * Una entrevista conversada: abre el micrófono y la conexión con el servidor, detecta cuándo
 * hablas (y se lo dice al servidor), le manda tu voz y reproduce la del entrenador. Si
 * empiezas a hablar mientras él habla, se calla. La voz no se guarda en ningún sitio.
 */
export class ConversacionEnVivo {
  private ws?: WebSocket;
  private contexto?: AudioContext;
  private flujo?: MediaStream;
  private nodo?: AudioWorkletNode;
  private readonly detector = new Detector();
  /** Audio a 16 kHz pendiente de enviar y lo de justo antes de empezar a hablar */
  private pendiente: number[] = [];
  private antes: Int16Array[] = [];
  private hablado = 0;
  private bloque: number[] = [];
  private fuentes = new Set<AudioBufferSourceNode>();
  private cursor = 0;
  /** El usuario ha cortado al entrenador pulsando: lo que quede de su turno no se oye */
  private sinAudio = false;
  private acabada = false;
  private silenciado = false;
  private cerrando = false;
  private estadoActual: EstadoVivo = 'conecta';
  /** Lee en voz alta la pregunta que ya está escrita: mientras suena, la voz no le corta
   *  (solo tocar la gota), porque si se cuela por el micrófono se tomaría como respuesta */
  private leyendo = false;
  private urlFinal = '';

  /** `url` puede llegar más tarde: al empezar hablando, el micrófono se prepara mientras se
   *  genera la primera pregunta */
  constructor(
    private readonly url: string | Promise<string>,
    private readonly avisos: AvisosVivo,
  ) {}

  async abrir(leer: boolean): Promise<void> {
    this.ponerEstado('conecta');
    this.leyendo = leer;
    try {
      this.flujo = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      return this.cerrar('permiso');
    }
    if (this.cerrando) return this.soltar();
    this.contexto = new AudioContext();
    // Tras el permiso del micrófono el navegador puede haberlo dejado en pausa
    this.contexto.resume().catch(() => undefined);
    const modulo = URL.createObjectURL(new Blob([PROCESADOR], { type: 'text/javascript' }));
    try {
      await this.contexto.audioWorklet.addModule(modulo);
    } finally {
      URL.revokeObjectURL(modulo);
    }
    if (this.cerrando) return this.soltar();
    this.nodo = new AudioWorkletNode(this.contexto, 'microfono');
    this.nodo.port.onmessage = (e: MessageEvent<Float32Array>) => this.alOir(e.data);
    this.contexto.createMediaStreamSource(this.flujo).connect(this.nodo);
    this.urlFinal = await this.url;
    if (this.cerrando) return this.soltar();
    this.conectar(leer);
  }

  /** Silenciar el micrófono: no se envía ni se escucha nada hasta activarlo */
  silenciar(si: boolean): void {
    this.silenciado = si;
    if (si && this.detector.hablando) this.callar();
    this.detector.reiniciar();
    if (si) this.ponerEstado('mudo');
    else if (this.estadoActual === 'mudo') this.ponerEstado(this.sonando() ? 'habla' : 'escucha');
  }

  /** Pulsar sobre la gota mientras habla: deja de oírse (su texto sigue llegando) */
  interrumpir(): void {
    if (this.estadoActual !== 'habla') return;
    this.leyendo = false;
    this.sinAudio = true;
    this.pararAudio();
    this.ponerEstado(this.silenciado ? 'mudo' : 'escucha');
  }

  /** Terminar la conversación (volver a escribir o salir) */
  cerrar(motivo?: 'fin' | 'permiso' | number): void {
    if (this.cerrando) return;
    this.cerrando = true;
    this.soltar();
    if (motivo !== undefined) this.avisos.cerrada(motivo);
  }

  private conectar(leer: boolean): void {
    const base = location.origin.replace(/^http/, 'ws');
    const ws = new WebSocket(`${base}${this.urlFinal}${leer ? '?leer=true' : ''}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') this.alMensaje(JSON.parse(e.data), leer);
      else this.reproducir(e.data as ArrayBuffer);
    };
    ws.onclose = (e) => {
      if (this.cerrando || ws !== this.ws) return;
      // Cada conexión con el modelo dura unos minutos: se abre otra y se sigue
      if (e.code === 4000) return this.conectar(false);
      // Terminada, se deja acabar la despedida antes de cerrar
      if (this.acabada && this.sonando()) return;
      this.cerrar(this.acabada ? 'fin' : e.code);
    };
  }

  private alMensaje(m: { tipo: string; texto?: string; practica?: Practica }, leer: boolean): void {
    switch (m.tipo) {
      case 'listo':
        this.ponerEstado(this.silenciado ? 'mudo' : leer ? 'piensa' : 'escucha');
        break;
      case 'oigo':
        this.avisos.oigo(m.texto ?? '');
        break;
      case 'digo':
        this.avisos.digo(m.texto ?? '');
        break;
      case 'cortado':
        this.pararAudio();
        break;
      case 'practica':
        this.sinAudio = false;
        this.avisos.practica(m.practica!);
        break;
      case 'fin':
        this.acabada = true;
        break;
    }
  }

  // ---------------------------------------------------------------- Tu voz

  private alOir(muestras: Float32Array): void {
    if (!this.contexto || this.cerrando) return;
    const pcm = aPcm16(muestras, this.contexto.sampleRate);
    for (const v of pcm) this.bloque.push(v);
    // Volumen y detección cada 20 ms (320 muestras a 16 kHz)
    while (this.bloque.length >= 320) {
      const trozo = Int16Array.from(this.bloque.splice(0, 320));
      let suma = 0;
      for (const v of trozo) suma += (v / 0x8000) ** 2;
      const rms = Math.sqrt(suma / trozo.length);
      this.alTrozo(trozo, rms);
    }
  }

  private alTrozo(trozo: Int16Array, rms: number): void {
    if (this.silenciado || this.ws?.readyState !== WebSocket.OPEN) return this.avisos.volumen(0);
    this.avisos.volumen(Math.min(1, rms * 5));
    if (this.leyendo && this.sonando()) return;
    const cambio = this.detector.oir(rms, this.sonando());
    if (cambio === 'empieza') {
      // Hablas mientras habla el entrenador: se calla
      this.sinAudio = false;
      this.pararAudio();
      this.ws.send(JSON.stringify({ tipo: 'habla' }));
      this.ponerEstado('escucha');
      this.hablado = 0;
      for (const t of this.antes) this.enviar(t);
      this.antes = [];
    }
    if (this.detector.hablando) {
      this.enviar(trozo);
      if (this.hablado >= MAX_HABLA) this.callar();
    } else {
      this.antes.push(trozo);
      let total = this.antes.reduce((n, t) => n + t.length, 0);
      while (total > ANTES) total -= this.antes.shift()!.length;
    }
    if (cambio === 'termina') this.callar();
  }

  private enviar(trozo: Int16Array): void {
    this.hablado += trozo.length;
    for (const v of trozo) this.pendiente.push(v);
    if (this.pendiente.length >= TROZO) this.vaciar();
  }

  private vaciar(): void {
    if (this.pendiente.length && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(Int16Array.from(this.pendiente).buffer);
    }
    this.pendiente = [];
  }

  private callar(): void {
    this.vaciar();
    this.detector.reiniciar();
    this.ws?.send(JSON.stringify({ tipo: 'calla' }));
    this.ponerEstado(this.silenciado ? 'mudo' : 'piensa');
  }

  // ---------------------------------------------------------------- Su voz

  private reproducir(datos: ArrayBuffer): void {
    const c = this.contexto;
    if (!c || this.sinAudio || this.detector.hablando) return;
    const pcm = new Int16Array(datos);
    const buffer = c.createBuffer(1, pcm.length, SALIDA);
    const canal = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) canal[i] = pcm[i] / 0x8000;
    const fuente = c.createBufferSource();
    fuente.buffer = buffer;
    fuente.connect(c.destination);
    this.cursor = Math.max(this.cursor, c.currentTime + 0.05);
    fuente.start(this.cursor);
    this.cursor += buffer.duration;
    this.fuentes.add(fuente);
    if (!this.silenciado) this.ponerEstado('habla');
    fuente.onended = () => {
      this.fuentes.delete(fuente);
      if (this.fuentes.size) return;
      this.leyendo = false;
      if (this.acabada) return this.cerrar('fin');
      if (this.estadoActual === 'habla') this.ponerEstado('escucha');
    };
  }

  private sonando(): boolean {
    return this.fuentes.size > 0;
  }

  private pararAudio(): void {
    for (const f of this.fuentes) {
      f.onended = null;
      f.stop();
    }
    this.fuentes.clear();
    this.cursor = 0;
  }

  private ponerEstado(e: EstadoVivo): void {
    this.estadoActual = e;
    this.avisos.estado(e);
  }

  /** Apaga el micrófono, el audio y la conexión */
  private soltar(): void {
    this.pararAudio();
    if (this.nodo) this.nodo.port.onmessage = null;
    this.flujo?.getTracks().forEach((t) => t.stop());
    this.contexto?.close().catch(() => undefined);
    const ws = this.ws;
    this.ws = undefined;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close(1000);
    this.flujo = this.contexto = this.nodo = undefined;
  }
}
