FROM node:20-alpine AS build
WORKDIR /app
COPY ui/package.json /app/package.json
RUN npm install --no-audit --no-fund
COPY ui/ /app/
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY docker/ui/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/ui/entrypoint.sh /docker-entrypoint.d/40-dashboard-mode.sh
RUN chmod +x /docker-entrypoint.d/40-dashboard-mode.sh
EXPOSE 8080
