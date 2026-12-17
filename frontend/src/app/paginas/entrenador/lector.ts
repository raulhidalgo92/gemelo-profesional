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

/**
 * Lee en voz alta los mensajes del entrenador con una voz natural generada en el servidor
 * (sin datos personales). Si no está disponible, usa la voz del navegador. Solo suena un
 * mensaje a la vez.
 */
@Injectable({ providedIn: 'root' })
export class LectorEntrenador {
  /** El mensaje que está sonando, o preparándose */
  readonly sonando = signal<string | null>(null);
  readonly cargando = signal<string | null>(null);
  private audio?: HTMLAudioElement;

  /** Lee el mensaje o, si ya estaba sonando, lo para */
  alternar(texto: string, url: string | null, ingles = false): void {
    const otro = this.sonando() !== texto && this.cargando() !== texto;
    this.parar();
    if (!otro) return;
    if (!url || typeof Audio === 'undefined') return this.delNavegador(texto, ingles);
    const a = new Audio(url);
    this.audio = a;
    this.cargando.set(texto);
    const fallo = () => {
      if (this.audio !== a) return;
      this.audio = undefined;
      this.cargando.set(null);
      this.delNavegador(texto, ingles);
    };
    a.onplaying = () => {
      if (this.audio !== a) return;
      this.cargando.set(null);
      this.sonando.set(texto);
    };
    a.onended = () => this.audio === a && this.parar();
    a.onerror = fallo;
    a.play()?.catch(fallo);
  }

  parar(): void {
    this.audio?.pause();
    this.audio = undefined;
    this.cargando.set(null);
    this.sonando.set(null);
    if (SINTESIS()) speechSynthesis.cancel();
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
