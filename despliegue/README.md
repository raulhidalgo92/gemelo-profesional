# Despliegue en el servidor

Guía para preparar un servidor virtual (Ubuntu 24.04, alojado en la UE).

## 1. Preparar el servidor

```bash
# Como root, nada más crear el servidor
adduser gemelo && usermod -aG sudo gemelo
rsync --archive --chown=gemelo:gemelo ~/.ssh /home/gemelo
# En /etc/ssh/sshd_config: PermitRootLogin no, PasswordAuthentication no
systemctl restart ssh

ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
apt update && apt install -y unattended-upgrades fail2ban
```

## 2. Instalar Docker

```bash
curl -fsSL https://get.docker.com | sh
usermod -aG docker gemelo
```

## 3. DNS

Crea un registro `A` del dominio (o subdominio) apuntando a la IPv4 del servidor.

## 4. Desplegar

```bash
git clone https://github.com/<usuario>/gemelo-profesional.git && cd gemelo-profesional
cp .env.example .env && nano .env      # contraseñas largas, claves de API y:
#   COMPOSE_PROFILES=caddy  DOMINIO=midominio.es  COOKIE_SEGURA=true
#   URL_PUBLICA=https://midominio.es  CORS_ORIGINS=https://midominio.es
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

## Alternativa: publicar desde un equipo con un túnel de Cloudflare

Sin IP pública ni puertos abiertos: el contenedor `tunel` abre una conexión saliente con
Cloudflare, que sirve el dominio con HTTPS y reenvía las visitas al frontend.

1. Con el DNS del dominio en Cloudflare, crea un túnel gestionado desde Cloudflare y una ruta
   pública por cada nombre (`midominio.es`, `www.midominio.es`) hacia `http://frontend:80`.
2. En `.env`: `COMPOSE_PROFILES=tunel`, `TUNEL_TOKEN=<token del conector>`, `DOMINIO`,
   `COOKIE_SEGURA=true`, `URL_PUBLICA` y `CORS_ORIGINS` con `https://midominio.es`.
3. Para convivir con la pila de desarrollo en el mismo equipo, usa otra carpeta (por ejemplo,
   un `git worktree`) con `COMPOSE_PROJECT_NAME=gemelo-prod`: contenedores, red y volúmenes
   quedan separados.
4. Arranca con el mismo comando de producción. La web solo está disponible mientras el equipo
   esté encendido.

## 6. Despliegue automático desde GitHub

Cada fusión en `main` se despliega sola: cuando la CI de ese push termina en verde, el flujo
`.github/workflows/despliegue.yml` entra por SSH en el servidor y ejecuta
`despliegue/desplegar.sh` con el commit fusionado. El script comprueba que el commit está en
`main` y que no retrocede respecto a lo desplegado, hace una copia de la base de datos en
`~/copias-despliegue` (guarda las cinco últimas), pone la copia del servidor en ese commit,
reconstruye y arranca los contenedores (el backend aplica las migraciones), espera a que todos
estén en marcha y limpia las imágenes viejas. Después, el flujo comprueba que
`https://<dominio>/api/salud` responde. También se puede lanzar a mano desde la pestaña
*Actions* (solo sobre `main`).

Antes de llegar aquí, la CI de cada PR y de cada push comprueba el formato y las pruebas de
Python y del frontend y hace una prueba de humo de producción: construye las imágenes con
`docker-compose.prod.yml`, arranca base de datos, backend y frontend sobre una base vacía (se
ejecutan todas las migraciones) y comprueba que la API y la portada responden a través de nginx.
`main` y `develop` están protegidas: solo se cambian con una PR y con la CI en verde.

Preparación, una sola vez:

```bash
# En el servidor: instalar el script
sudo install -m 755 ~/gemelo/despliegue/desplegar.sh /usr/local/bin/gemelo-desplegar

# En tu equipo: una clave solo para el despliegue, sin contraseña
ssh-keygen -t ed25519 -N '' -C despliegue-github -f clave-despliegue
# En el servidor, una línea en ~/.ssh/authorized_keys: la clave solo puede ejecutar el script
#   command="/usr/local/bin/gemelo-desplegar",restrict ssh-ed25519 AAAA... despliegue-github
# La huella del servidor, para fijarla en GitHub
ssh-keyscan -t ed25519 <ip-del-servidor>
```

En GitHub (*Settings → Environments*), un entorno `produccion` limitado a la rama `main`, con
estos secretos:

| Secreto | Contenido |
|---|---|
| `DESPLIEGUE_SERVIDOR` | IP o nombre del servidor |
| `DESPLIEGUE_USUARIO` | usuario del servidor |
| `DESPLIEGUE_CLAVE_SSH` | clave privada `clave-despliegue` (después, bórrala del equipo) |
| `DESPLIEGUE_HOST_CONOCIDO` | la línea que devuelve `ssh-keyscan` |

Si un despliegue falla, el error queda en el registro de *Actions* y el servidor sigue con lo que
haya arrancado. Si una migración estropea los datos, se restaura la copia previa con
`pg_restore --clean`. Para volver atrás se revierte el cambio con una PR a `main`, que se despliega
igual que cualquier otra.

## 7. Copias de seguridad

```bash
docker compose exec -T db pg_dump -U gemelo gemelo | gzip > copia_$(date +%F).sql.gz
```

Se recomienda activar también las copias automáticas del proveedor.
