#!/bin/sh
# Deja en build/ una carpeta lista para cada Lambda.
set -eu
rm -rf build
mkdir -p build/api

# api: esbuild no emite los metadatos de decoradores que usa NestJS. Va compilada por Nest, con
# sus dependencias de producción.
npm run build
cp -R dist package.json package-lock.json .npmrc build/api/
npm ci --prefix build/api --omit=dev --ignore-scripts --no-audit --no-fund

# Las otras dos no usan decoradores: caben en un solo archivo y arrancan más rápido.
for lambda in programador notificador; do
  npx esbuild "src/lambdas/$lambda.ts" --bundle --platform=node --target=node26 --format=cjs \
    --outfile="build/$lambda/index.js" --log-level=warning
done
