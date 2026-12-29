# The panel, apart from the daemon: updating one doesn't bring the servers down. See docker-compose.panel.yml.
FROM oven/bun:1.4.5-slim AS page
WORKDIR /panel
COPY panel/package.json panel/bun.lock panel/bunfig.toml ./
# the packages are kept between one deploy and the next
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --ignore-scripts
COPY panel .
RUN bun run check

# the packages are only of the page, which is already built: the panel itself needs nothing but Bun
FROM oven/bun:1.4.5-slim
WORKDIR /yukirito
COPY --from=page /panel/dist dist
COPY panel/migrations migrations
COPY panel/src src
ENV PANEL_HOST=0.0.0.0
USER bun
EXPOSE 8080
ENTRYPOINT ["bun", "src/main.ts"]
