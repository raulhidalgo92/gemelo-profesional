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

## 5. Copias de seguridad

```bash
docker compose exec -T db pg_dump -U gemelo gemelo | gzip > copia_$(date +%F).sql.gz
```

Se recomienda activar también las copias automáticas del proveedor.
