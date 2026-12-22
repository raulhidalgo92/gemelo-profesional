// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Injectable, signal } from '@angular/core';

const SINTESIS = (): boolean =>
  typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';

/** Huella corta del texto: la dirección del audio cambia si cambia el mensaje (la caché del
 *  navegador no devuelve el de antes) */
export function huella(texto: string): string {
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h << 5) + h + texto.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** El audio del servidor: WAV (PCM de 16 bits, mono, 24 kHz) que llega a medida que se genera */
const CABECERA_WAV = 44;
const FRECUENCIA = 24000;
const FLUJO = (): boolean =>
  typeof AudioContext !== 'undefined' &&
  typeof fetch === 'function' &&
  typeof ReadableStream !== 'undefined';

/**
 * Lee en voz alta los mensajes del entrenador con la misma voz que la conversación por voz,
 * generada en el servidor (sin datos personales). El audio suena en cuanto llega el primer
 * trozo, sin esperar al resto. Si no está disponible, usa la voz del navegador. Solo suena un
 * mensaje a la vez.
 */
@Injectable({ providedIn: 'root' })
export class LectorEntrenador {
  /** El mensaje que está sonando, o preparándose */
  readonly sonando = signal<string | null>(null);
  readonly cargando = signal<string | null>(null);
  private audio?: HTMLAudioElement;
  private flujo?: { cancelar: AbortController; contexto?: AudioContext };

  /** Lee el mensaje o, si ya estaba sonando, lo para */
  alternar(texto: string, url: string | null, ingles = false): void {
    const otro = this.sonando() !== texto && this.cargando() !== texto;
    this.parar();
    if (!otro) return;
    if (!url) return this.delNavegador(texto, ingles);
    if (FLUJO()) {
      this.enFlujo(texto, url, ingles);
      return;
    }
    if (typeof Audio === 'undefined') return this.delNavegador(texto, ingles);
    this.conAudio(texto, url, ingles);
  }

  parar(): void {
    this.audio?.pause();
    this.audio = undefined;
    if (this.flujo) {
      this.flujo.cancelar.abort();
      this.flujo.contexto?.close().catch(() => undefined);
      this.flujo = undefined;
    }
    this.cargando.set(null);
    this.sonando.set(null);
    if (SINTESIS()) speechSynthesis.cancel();
  }

  /** Reproduce el audio mientras se descarga (Web Audio). Si el servidor ha tenido que usar
   *  el servicio de voz de respaldo (MP3), lo reproduce entero al llegar. */
  private async enFlujo(texto: string, url: string, ingles: boolean): Promise<void> {
    // El contexto de audio se crea en el mismo clic: algunos navegadores (Safari) no dejan
    // que suene uno creado después de esperar a la red
    const c = new AudioContext();
    const f = { cancelar: new AbortController(), contexto: c };
    this.flujo = f;
    this.cargando.set(texto);
    const vigente = () => this.flujo === f;
    try {
      const r = await fetch(url, { signal: f.cancelar.signal, credentials: 'same-origin' });
      if (!r.ok || !r.body) throw new Error(`voz ${r.status}`);
      if (!(r.headers.get('content-type') ?? '').includes('wav')) {
        const mp3 = URL.createObjectURL(await r.blob());
        if (!vigente()) return URL.revokeObjectURL(mp3);
        this.flujo = undefined;
        c.close().catch(() => undefined);
        return this.conAudio(texto, mp3, ingles, () => URL.revokeObjectURL(mp3));
      }
      const lector = r.body.getReader();
      let cabecera = CABECERA_WAV;
      let resto: Uint8Array | null = null;
      let cursor = c.currentTime + 0.05;
      // Termina cuando ha llegado todo y no queda nada sonando (el audio suele llegar antes
      // de que el servidor cierre: puede haber terminado de sonar antes del final)
      let sonandoAun = 0;
      let descargado = false;
      const quizaFin = () => {
        if (descargado && !sonandoAun && vigente()) this.parar();
      };
      for (;;) {
        const { value, done } = await lector.read();
        if (done || !vigente()) break;
        let datos: Uint8Array = value;
        if (cabecera) {
          const salto = Math.min(cabecera, datos.length);
          datos = datos.subarray(salto);
          cabecera -= salto;
        }
        if (resto) {
          const junto = new Uint8Array(resto.length + datos.length);
          junto.set(resto);
          junto.set(datos, resto.length);
          datos = junto;
          resto = null;
        }
        if (datos.length % 2) {
          resto = datos.slice(-1);
          datos = datos.subarray(0, datos.length - 1);
        }
        if (!datos.length) continue;
        const pcm = new Int16Array(datos.slice().buffer);
        const buffer = c.createBuffer(1, pcm.length, FRECUENCIA);
        const canal = buffer.getChannelData(0);
        for (let i = 0; i < pcm.length; i++) canal[i] = pcm[i] / 0x8000;
        const fuente = c.createBufferSource();
        fuente.buffer = buffer;
        fuente.connect(c.destination);
        cursor = Math.max(cursor, c.currentTime + 0.05);
        fuente.start(cursor);
        cursor += buffer.duration;
        sonandoAun++;
        fuente.onended = () => {
          sonandoAun--;
          quizaFin();
        };
        if (this.cargando() === texto) {
          this.cargando.set(null);
          this.sonando.set(texto);
        }
      }
      if (!vigente()) return;
      if (this.cargando() === texto) throw new Error('sin audio');
      descargado = true;
      quizaFin();
    } catch {
      if (!vigente()) return;
      this.parar();
      this.delNavegador(texto, ingles);
    }
  }

  private conAudio(texto: string, url: string, ingles: boolean, alAcabar?: () => void): void {
    const a = new Audio(url);
    this.audio = a;
    this.cargando.set(texto);
    const fallo = () => {
      if (this.audio !== a) return;
      this.audio = undefined;
      this.cargando.set(null);
      alAcabar?.();
      this.delNavegador(texto, ingles);
    };
    a.onplaying = () => {
      if (this.audio !== a) return;
      this.cargando.set(null);
      this.sonando.set(texto);
    };
    a.onended = () => {
      alAcabar?.();
      if (this.audio === a) this.parar();
    };
    a.onerror = fallo;
    a.play()?.catch(fallo);
  }

  /** Respaldo: la síntesis del navegador, con una voz instalada en el equipo si la hay */
  private delNavegador(texto: string, ingles: boolean): void {
    if (!SINTESIS()) return;
    const frase = new SpeechSynthesisUtterance(texto);
    frase.lang = ingles ? 'en-GB' : 'es-ES';
    const idioma = ingles ? 'en' : 'es';
    const voces = speechSynthesis
      .getVoices()
      .filter((v) => v.lang.toLowerCase().startsWith(idioma));
    const voz = voces.find((v) => v.localService) ?? voces[0];
    if (voz) frase.voice = voz;
    const fin = () => this.sonando() === texto && this.sonando.set(null);
    frase.onend = fin;
    frase.onerror = fin;
    this.sonando.set(texto);
    speechSynthesis.speak(frase);
  }
}
