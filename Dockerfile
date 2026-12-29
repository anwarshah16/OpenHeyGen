FROM node:26-bookworm-slim AS build
WORKDIR /studio

# Resolve the workspace links before copying the editor source.
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/runner/package.json apps/runner/
COPY packages/contracts/package.json packages/contracts/
COPY packages/providers/package.json packages/providers/
COPY packages/studio-core/package.json packages/studio-core/
COPY packages/ui-theme/package.json packages/ui-theme/
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build

FROM caddy:2-alpine
COPY --from=build /studio/apps/web/dist/ /srv/
USER 65532:65532
EXPOSE 8080
CMD ["caddy", "file-server", "--root", "/srv", "--listen", ":8080"]
