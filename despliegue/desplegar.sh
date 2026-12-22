#!/usr/bin/env bash
# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
#
# Despliega en el servidor un commit de main. Lo ejecuta GitHub Actions por SSH con una clave
# que solo puede lanzar este script (orden forzada en authorized_keys), así que el commit llega
# en SSH_ORIGINAL_COMMAND. A mano: gemelo-desplegar <commit>.
# Se instala con: sudo install -m 755 despliegue/desplegar.sh /usr/local/bin/gemelo-desplegar
set -euo pipefail

CARPETA=${GEMELO_CARPETA:-$HOME/gemelo}
COPIAS=${GEMELO_COPIAS:-$HOME/copias-despliegue}
CONSERVAR=5
COMMIT=${SSH_ORIGINAL_COMMAND:-${1:-}}
COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.prod.yml)

aviso() { printf '[%(%F %T)T] %s\n' -1 "$*"; }
fallo() {
  aviso "ERROR: $*"
  exit 1
}

# Un solo despliegue a la vez
exec 9>"${XDG_RUNTIME_DIR:-/tmp}/gemelo-desplegar.lock"
flock -n 9 || fallo "ya hay un despliegue en curso"

[[ $COMMIT =~ ^[0-9a-f]{40}$ ]] || fallo "hace falta el commit completo (40 caracteres)"
cd "$CARPETA"

git fetch --quiet origin main
git merge-base --is-ancestor "$COMMIT" origin/main || fallo "el commit $COMMIT no está en main"
# Nunca hacia atrás: lo desplegado tiene que estar contenido en el commit nuevo
git merge-base --is-ancestor HEAD "$COMMIT" || fallo "el commit no contiene lo que ya está desplegado"
[[ -z $(git status --porcelain --untracked-files=no) ]] || fallo "hay cambios sin guardar en $CARPETA"

anterior=$(git rev-parse --short HEAD)
# Copia de la base de datos antes de tocar nada: las migraciones no siempre se pueden deshacer.
# Si la base no está en marcha (primer arranque) no hay nada que copiar.
if [[ -n $("${COMPOSE[@]}" ps --status running --quiet db) ]]; then
  install -m 700 -d "$COPIAS"
  copia="$COPIAS/gemelo-$(date +%F-%H%M%S)-${anterior}.dump"
  ( umask 077
    "${COMPOSE[@]}" exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' >"$copia"
  ) || { rm -f "$copia"; fallo "no se ha podido copiar la base de datos"; }
  aviso "Copia de la base de datos: $copia ($(du -h "$copia" | cut -f1))"
  # Solo las últimas copias: las diarias ya las hace gemelo-copia
  find "$COPIAS" -maxdepth 1 -name 'gemelo-*.dump' -printf '%T@ %p\n' | sort -rn |
    tail -n +$((CONSERVAR + 1)) | cut -d' ' -f2- | xargs -r rm -f
fi

git switch --quiet -C main "$COMMIT"
git branch --quiet --set-upstream-to=origin/main main
aviso "Desplegando $(git log -1 --format='%h %s') (antes: $anterior)"

# El backend aplica las migraciones al arrancar (ver docker-compose.prod.yml)
"${COMPOSE[@]}" up -d --build --quiet-pull

# Espera a que los servicios estén en marcha; un contenedor que se reinicia en bucle es un fallo
for _ in $(seq 1 30); do
  sleep 4
  parados=$("${COMPOSE[@]}" ps --format '{{.Service}} {{.State}}' | awk '$2 != "running"')
  [[ -z $parados ]] && break
done
[[ -z $parados ]] || fallo "servicios sin arrancar: $parados"

# Libera las imágenes y la caché de compilación que ya no se usan
docker image prune --force >/dev/null
docker builder prune --force --filter until=168h >/dev/null
aviso "Desplegado $(git rev-parse --short HEAD)"
