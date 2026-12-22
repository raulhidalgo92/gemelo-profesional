# 0011 · Despliegue continuo en el servidor

- **Estado**: aceptada
- **Fecha**: 2026-12-22

## Contexto

La aplicación se sirve desde un servidor virtual de OVH en Madrid, publicado con un túnel de Cloudflare (ver `despliegue/README.md`). Hasta ahora, cada versión se desplegaba a mano: entrar por SSH, actualizar la copia del repositorio y reconstruir los contenedores. El flujo de ramas ya marca qué está listo para publicar: lo que llega a `main` desde `develop` con la CI en verde.

## Decisión

Antes de desplegar, el código pasa por varias barreras:

- **Protección de ramas**: `main` y `develop` solo cambian con una PR y con la CI en verde (Python, frontend y prueba de humo), también para el administrador.
- **CI de cada PR y de cada push**: formato (ruff y Prettier), pruebas de `core`, `backend` e `ingesta` contra PostgreSQL, compilación y pruebas del frontend.
- **Prueba de humo de producción**: construye las mismas imágenes que el servidor con `docker-compose.prod.yml`, arranca base de datos, backend y frontend sobre una base vacía y comprueba que la API (`/api/salud`) y la portada responden a través de nginx y que las migraciones llegan a la última. Las pruebas del backend crean las tablas desde los modelos, así que esta es la única prueba que ejecuta de verdad las migraciones antes de producción; también es la única que prueba la imagen de nginx y su configuración.

Cada push a `main` (la fusión de la PR de `develop`) se despliega solo, con GitHub Actions:

1. El flujo `Despliegue` se dispara cuando termina la CI de ese push y solo si ha pasado. Nunca se ejecuta por una PR, y dos despliegues no se solapan.
2. Entra en el servidor por SSH con una clave propia del despliegue. En `authorized_keys` esa clave tiene una orden forzada y `restrict`: solo puede ejecutar `gemelo-desplegar`, sin terminal ni reenvíos. Lo único que recibe es el commit que hay que desplegar.
3. El script comprueba que el commit está en `main` y que contiene lo ya desplegado (nunca retrocede), hace una copia de la base de datos (guarda las cinco últimas, aparte de la copia diaria), pone la copia del servidor en ese commit, reconstruye y arranca los contenedores (el backend aplica las migraciones al arrancar), espera a que todos estén en marcha y libera las imágenes que ya no se usan.
4. Al terminar, el flujo comprueba que la web responde (`/api/salud`) desde Internet.

Los datos de acceso (servidor, usuario, clave y huella del servidor) son secretos del entorno `produccion` de GitHub, que solo admite la rama `main`. No están en el repositorio, que es público. La huella del servidor va fijada, así que una conexión a otro equipo se rechaza.

## Alternativas descartadas

- **Ejecutor propio de GitHub en el servidor**: evita abrir el SSH a GitHub, pero en un repositorio público ejecuta código ajeno si alguien abre una PR desde un fork. GitHub lo desaconseja.
- **Que el servidor consulte `main` cada pocos minutos** (un temporizador con `git fetch`): no necesita secretos en GitHub, pero el resultado del despliegue no queda a la vista en la PR ni en *Actions*, y el servidor no sabe si la CI pasó.
- **Publicar imágenes en un registro y descargarlas en el servidor**: compila fuera del servidor, que es pequeño, pero añade un registro y otra credencial. Con la compilación en el servidor (unos minutos) es suficiente para el volumen del proyecto.

## Consecuencias

- Publicar una versión es fusionar la PR de `develop` a `main`; el resultado se ve en *Actions* y en el entorno `produccion`.
- Si la clave se filtrara, solo serviría para desplegar un commit que ya esté en `main`.
- No hay vuelta atrás automática, porque las migraciones de la base de datos no siempre se pueden deshacer. Un error se corrige con otra PR a `main` (por ejemplo, revirtiendo el cambio) y, si una migración estropea datos, se restaura la copia previa al despliegue.
- La prueba de humo añade unos minutos a cada CI a cambio de detectar antes de producción los fallos de migraciones, imágenes y configuración de nginx.
