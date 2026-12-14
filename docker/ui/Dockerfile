FROM node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293 AS build
WORKDIR /app
COPY ui/package.json ui/package-lock.json /app/
RUN npm ci --no-audit --no-fund
COPY ui/ /app/
RUN npm run build

FROM nginx:1.27-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10
COPY --from=build /app/dist /usr/share/nginx/html
COPY docker/ui/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/ui/entrypoint.sh /docker-entrypoint.d/40-dashboard-mode.sh
RUN chmod +x /docker-entrypoint.d/40-dashboard-mode.sh
EXPOSE 8080
