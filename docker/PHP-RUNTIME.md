# PHP security runtime

The application uses Apache event MPM and PHP-FPM. Both CLI and the HTTP worker
must contain the security fixes; copying only a newer FPM binary is insufficient.

CI resolves the current official PHP Apache and FPM images once and requires
matching stable versions. Both platforms use those digests, the same Caddy
and Python images, the current standalone Miniflare 2 CLI, and the latest
Apache 2.4 source release checked against its published SHA-256. For a local
build without CI arguments, the Dockerfile retains its known baseline.

The image smoke check asserts the CLI/FPM versions, Apache event configuration,
and the PHP/extension versions returned by a real FastCGI request. Its temporary
probe is confined to the synthetic smoke container and removed after use.
