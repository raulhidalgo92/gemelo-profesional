// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Routes } from '@angular/router';

import { MarcoAcceso } from './diseno/marco-acceso';
import { MarcoApp } from './diseno/marco-app';
import { bienvenidaHecha, conSesion, fueraDeLaApp, sinSesion } from './nucleo/guardas';

export const routes: Routes = [
  // Portada pública: con sesión, la guarda lleva a la aplicación
  {
    path: '',
    pathMatch: 'full',
    title: 'Gemelo profesional',
    canActivate: [sinSesion],
    loadComponent: () => import('./paginas/portada/portada').then((m) => m.PortadaPagina),
  },
  // Acceso (sin sesión)
  {
    path: '',
    component: MarcoAcceso,
    canActivate: [sinSesion],
    children: [
      {
        path: 'entrar',
        title: 'Entrar · Gemelo profesional',
        loadComponent: () => import('./paginas/acceso/entrar').then((m) => m.EntrarPagina),
      },
      {
        path: 'registro',
        title: 'Crea tu cuenta · Gemelo profesional',
        loadComponent: () => import('./paginas/acceso/registro').then((m) => m.RegistroPagina),
      },
      {
        path: 'recuperar',
        title: 'Recuperar la contraseña · Gemelo profesional',
        // En el móvil, «‹ Entrar» arriba en lugar del logo (prototipo móvil)
        data: { atras: ['Entrar', '/entrar'] },
        loadComponent: () => import('./paginas/acceso/recuperar').then((m) => m.RecuperarPagina),
      },
      {
        path: 'recuperar/codigo',
        title: 'Revisa tu correo · Gemelo profesional',
        data: { atras: ['Recuperar', '/recuperar'] },
        loadComponent: () =>
          import('./paginas/acceso/recuperar-codigo').then((m) => m.RecuperarCodigoPagina),
      },
      {
        path: 'registro/codigo',
        title: 'Revisa tu correo · Gemelo profesional',
        data: { atras: ['Registro', '/registro'] },
        loadComponent: () =>
          import('./paginas/acceso/verificar-codigo').then((m) => m.VerificarCodigoPagina),
      },
    ],
  },
  {
    path: 'verificar',
    component: MarcoAcceso,
    children: [
      {
        path: '',
        title: 'Activando tu cuenta · Gemelo profesional',
        loadComponent: () =>
          import('./paginas/acceso/verificar-enlace').then((m) => m.VerificarEnlacePagina),
      },
    ],
  },
  // Enlace del correo de recuperación: funciona también con una sesión abierta
  {
    path: 'restablecer',
    component: MarcoAcceso,
    children: [
      {
        path: '',
        title: 'Nueva contraseña · Gemelo profesional',
        loadComponent: () =>
          import('./paginas/acceso/restablecer').then((m) => m.RestablecerPagina),
      },
    ],
  },
  {
    path: 'privacidad',
    title: 'Privacidad · Gemelo profesional',
    canMatch: [fueraDeLaApp],
    loadComponent: () =>
      import('./paginas/portada/privacidad').then((m) => m.PrivacidadPublicaPagina),
  },

  // Bienvenida tras activar la cuenta
  {
    path: 'bienvenida',
    title: 'Bienvenida · Gemelo profesional',
    canActivate: [conSesion],
    loadComponent: () => import('./paginas/bienvenida/bienvenida').then((m) => m.BienvenidaPagina),
  },

  // Aplicación (con sesión)
  {
    path: '',
    component: MarcoApp,
    canActivate: [conSesion, bienvenidaHecha],
    children: [
      {
        path: 'gemelo',
        title: 'Mi gemelo',
        loadComponent: () => import('./paginas/gemelo/gemelo').then((m) => m.GemeloPagina),
      },
      {
        path: 'futuro',
        title: 'Mi futuro',
        loadComponent: () => import('./paginas/futuro/futuro').then((m) => m.FuturoPagina),
      },
      {
        path: 'empleo',
        title: 'Empleo',
        loadComponent: () => import('./paginas/empleo/empleo').then((m) => m.EmpleoPagina),
      },
      {
        path: 'empleo/comparar',
        title: 'Comparar una oferta · Empleo',
        loadComponent: () => import('./paginas/empleo/comparar').then((m) => m.CompararPagina),
      },
      {
        path: 'empleo/pegada',
        title: 'Oferta pegada · Empleo',
        loadComponent: () => import('./paginas/empleo/oferta').then((m) => m.OfertaPagina),
      },
      {
        path: 'empleo/:id',
        title: 'Oferta · Empleo',
        loadComponent: () => import('./paginas/empleo/oferta').then((m) => m.OfertaPagina),
      },
      {
        path: 'formacion',
        title: 'Formación',
        loadComponent: () => import('./paginas/formacion/formacion').then((m) => m.FormacionPagina),
      },
      {
        path: 'formacion/:codigo',
        title: 'Curso · Formación',
        loadComponent: () => import('./paginas/formacion/curso').then((m) => m.CursoPagina),
      },
      {
        path: 'entrenador',
        title: 'Entrenador',
        loadComponent: () =>
          import('./paginas/entrenador/entrenador').then((m) => m.EntrenadorPagina),
      },
      {
        // «nueva» (con ?tipo=…&ref=…) empieza en la antesala; un número abre una práctica
        path: 'entrenador/practica/:id',
        title: 'Práctica · Entrenador',
        // A pantalla completa: la práctica lleva su propia barra arriba y su caja abajo
        data: { practica: true },
        loadComponent: () => import('./paginas/entrenador/practica').then((m) => m.PracticaPagina),
      },
      {
        path: 'cuenta',
        title: 'Mi cuenta',
        // En el móvil, una pantalla apilada: «‹» vuelve a donde estabas
        data: { apilada: true },
        loadComponent: () => import('./paginas/cuenta/cuenta').then((m) => m.CuentaPagina),
      },
      {
        path: 'privacidad',
        title: 'Privacidad · Gemelo profesional',
        data: { apilada: true },
        loadComponent: () => import('./paginas/acceso/privacidad').then((m) => m.PrivacidadPagina),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
