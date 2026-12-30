FROM php:8.3-fpm-alpine

RUN apk add --no-cache \
    git curl zip unzip libpng-dev libzip-dev oniguruma-dev icu-dev supervisor \
    && docker-php-ext-install pdo_mysql mbstring zip gd intl pcntl bcmath

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html
COPY composer.json ./
RUN composer install --no-dev --no-scripts --prefer-dist --no-interaction || true

COPY . .
RUN chown -R www-data:www-data storage bootstrap/cache 2>/dev/null || true

EXPOSE 9000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD php-fpm -t || exit 1
CMD ["php-fpm"]
