# Stage 1: Build the app
FROM node:22-alpine AS build
WORKDIR /app

RUN npm install -g pnpm@10

# Dependencies first so the layer is cached while sources change
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

ENV NODE_ENV=production

RUN pnpm build

# Stage 2: Serve with Nginx
FROM nginx:alpine AS runner

# Home Assistant credentials arrive at run time (docker run -e HA_URL -e HA_TOKEN)
# and are written to config.js by the nginx entrypoint, so the image and the
# registry never hold a token. No ENV default: an empty ENV still trips the
# image linter for secrets.
COPY --from=build /app/dist /usr/share/nginx/html
COPY docker-entrypoint.d/ /docker-entrypoint.d/
RUN chmod +x /docker-entrypoint.d/40-aurora-config.sh

# Nginx config for SPA routing
RUN printf "server {\n  listen 80;\n  server_name _;\n  root /usr/share/nginx/html;\n  index index.html;\n  location /assets/ {\n    add_header Cache-Control \"public, max-age=31536000, immutable\";\n    try_files \$uri =404;\n  }\n  location / {\n    try_files \$uri \$uri/ /index.html;\n  }\n}\n" > /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
