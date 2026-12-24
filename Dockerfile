# CloudRcade release: tested webRcade 0.2.3 runtime plus maintained overlays.
# Source-build reference: docker/Dockerfile.upstream; see docs/architecture.md.
# Upstream supplies architecture-independent browser assets, never native tools.
ARG PYTHON_IMAGE=python:3-alpine@sha256:13776e2caf0d34b5e76aedb7cec8682d4912b694e2cfda15ec7391124c1d211b
ARG PHP_FPM=php:fpm@sha256:cc26e15a96c62e9851b836c8f4ebf275092f6c0ae7205b0b768dbb281396b7e7
ARG PHP_APACHE=php:apache@sha256:2d32fba858407e43fb6693f2c90054dede2f4277c74380910c4482f4091491ac
ARG CADDY_IMAGE=caddy:alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
ARG ASSET_PLATFORM=linux/amd64
FROM --platform=$ASSET_PLATFORM webrcade/webrcade@sha256:77789de80c2963d58631b57306335638eec8f6425c66b7d6868576f0ea5f7a49 AS upstream
FROM --platform=$BUILDPLATFORM ${PYTHON_IMAGE} AS overlays
COPY --from=upstream /var/www/html/play /source/play
WORKDIR /work
COPY deploy/webrcade/patch-player.py deploy/webrcade/prepare-touch.py deploy/webrcade/patch-clock-core.py deploy/webrcade/patch-psx-stream.py ./
COPY src/react/screens/releasenotes/notes.json ./release-notes.json
COPY deploy/webrcade/touch/ ./touch/
COPY release/3ds/app/ /extra/retro-azahar/
COPY release/psp/app/ /extra/retro-ppsspp/
RUN WEBRCADE_SOURCE_ROOT=/source WEBRCADE_PLAYER_OUTPUT=/out-player.js python3 patch-player.py \
 && WEBRCADE_SOURCE_ROOT=/source WEBRCADE_EXTRA_APPS=/extra WEBRCADE_TOUCH_ROOT=/out-pages python3 prepare-touch.py

FROM ${PHP_FPM} AS php-fpm
FROM ${CADDY_IMAGE} AS caddy

FROM ${PHP_APACHE} AS web
COPY --from=php-fpm /usr/local/sbin/php-fpm /usr/local/sbin/php-fpm
ARG MINIFLARE_VERSION=2.14.4
RUN apt-get update && apt-get upgrade -y \
 && apt-get install -y --no-install-recommends python3 mame-tools nodejs npm openssl \
 && npm install -g "miniflare@$MINIFLARE_VERSION" \
 && a2dismod php mpm_prefork \
 && a2enmod mpm_event headers proxy_http proxy_fcgi setenvif ssl http2 \
 && mkdir -p /usr/local/apache2/conf/ssl \
 && printf '\nEnableMMAP off\nEnableSendfile off\n' >> /etc/apache2/apache2.conf \
 && rm -rf /var/lib/apt/lists/*
COPY docker/build-apache-runtime.sh /usr/local/bin/build-apache-runtime
ARG HTTPD_VERSION=2.4.72
ARG HTTPD_SHA256=da1f6afbe82a8f4425a0b1990c7faf1f8dc0432e12ed540680c6d9054ec37051
RUN sh /usr/local/bin/build-apache-runtime && rm /usr/local/bin/build-apache-runtime
COPY --from=php-fpm /usr/local/etc/php-fpm.conf /usr/local/etc/php-fpm.conf
COPY --from=php-fpm /usr/local/etc/php-fpm.d/ /usr/local/etc/php-fpm.d/
COPY deploy/webrcade/php-fpm.conf /usr/local/etc/php-fpm.d/zz-cloudrcade.conf
COPY deploy/webrcade/php-fpm-apache.conf /etc/apache2/conf-enabled/php-fpm.conf
RUN php-fpm --test
COPY --from=upstream /var/www/html/ /var/www/html/
COPY --from=upstream /var/www/cors.js /var/www/cors.js
COPY --from=upstream /etc/apache2/sites-available/000-default.conf /etc/apache2/sites-available/000-default.conf
COPY --from=upstream /usr/local/bin/generate-certificate.sh /usr/local/bin/setup-https.sh /usr/local/bin/
LABEL org.opencontainers.image.title="cloudRcade" \
      org.opencontainers.image.source="https://github.com/jacoknapp/cloudrcade" \
      org.opencontainers.image.description="Self-hosted webRcade fork with cloud saves and touch controls"
COPY --from=overlays /out-pages /var/www/touch/pages
COPY --from=overlays /out-player.js /var/www/html/play/static/js/main.7ac86965.chunk.js
COPY deploy/webrcade/touch /var/www/touch
COPY release/3ds/app/ /var/www/touch/apps/retro-azahar/
COPY release/3ds/sources/ /var/www/html/licenses/sources/
COPY release/psp/app/ /var/www/touch/apps/retro-ppsspp/
COPY release/psp/sources/ /var/www/html/licenses/sources/
COPY release/gamecube/app/ /var/www/html/experimental/gamecube/
COPY deploy/webrcade/retro-dolphin/apache.conf /etc/apache2/conf-enabled/gamecube.conf
COPY release/wii/app/ /var/www/html/experimental/wii/
COPY deploy/webrcade/retro-wii/apache.conf /etc/apache2/conf-enabled/wii.conf
COPY release/ps2/app/ /var/www/html/experimental/ps2/
COPY release/ps2/sources/ /var/www/html/licenses/sources/
COPY deploy/webrcade/retro-play/apache.conf /etc/apache2/conf-enabled/ps2.conf
# Deploy qualified images explicitly, preserving the current release policy.
LABEL com.centurylinklabs.watchtower.enable="false"
COPY LICENSE LICENSE-third-party NOTICE THIRD_PARTY.md /var/www/html/licenses/
COPY LICENSES/ /var/www/html/licenses/texts/
COPY deploy/webrcade/rom-library.conf /etc/apache2/conf-enabled/rom-library.conf
COPY --from=caddy /usr/bin/caddy /usr/local/bin/caddy
COPY deploy/webrcade/http3.Caddyfile /etc/caddy/Caddyfile
COPY deploy/webrcade/environment.py deploy/webrcade/refresh-feed.py deploy/webrcade/service.py deploy/webrcade/mount_layout.py deploy/webrcade/metadata_lookup.py /usr/local/share/cloudrcade/
ENV WEBRCADE_APP_NAME=cloudЯcade WEBRCADE_STORAGE_PREFIX=cloudrcade \
    NEXTCLOUD_SAVE_FOLDER=CloudRcade WEBRCADE_ENABLE_3DS=true \
    WEBRCADE_ROM_ROOT=/var/www/html/content WEBRCADE_STATE_PATH=/data \
    WEBRCADE_SCAN_ENABLED=true WEBRCADE_SCAN_INTERVAL_SECONDS=21600
CMD ["python3", "/usr/local/share/cloudrcade/service.py"]
STOPSIGNAL SIGTERM
EXPOSE 80 443/tcp 443/udp

# Compatibility target for existing build commands. Both targets include GameCube.
FROM web AS web-gamecube
