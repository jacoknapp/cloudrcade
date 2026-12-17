# PHP security runtime

The application uses Apache event MPM and PHP-FPM. Both CLI and the HTTP worker
must contain the security fixes; copying only a newer FPM binary is insufficient.

The Apache and FPM stages use matching official PHP 8.3.37 Bookworm images.
The Apache image supplies the CLI and shared extensions. The FPM stage supplies
the server binary and configuration. Upgrade both tags together and update the
expected versions in the image smoke test.

The image smoke check asserts the CLI/FPM versions, Apache event configuration,
and the PHP/extension versions returned by a real FastCGI request. Its temporary
probe is confined to the synthetic smoke container and removed after use.
