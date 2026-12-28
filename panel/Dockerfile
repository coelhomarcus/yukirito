# The panel, apart from the daemon: updating one doesn't bring the servers down. See docker-compose.panel.yml.
FROM oven/bun:1.4.5-slim AS page
WORKDIR /page
COPY panel/web/package.json panel/web/bun.lock panel/web/bunfig.toml ./
# the packages are kept between one deploy and the next
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile --ignore-scripts
COPY panel/web .
RUN bun run check

FROM eclipse-temurin:25-jdk AS build
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /yukirito
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY daemon/pom.xml daemon/pom.xml
COPY panel panel
COPY --from=page /page/dist panel/web/dist
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -ntp -q package -pl panel

FROM eclipse-temurin:25-jre
RUN useradd --system yukirito
WORKDIR /yukirito
COPY --from=build /yukirito/panel/target/panel.jar .
COPY --from=build /yukirito/panel/migrations migrations
ENV PANEL_HOST=0.0.0.0 LANG=C.UTF-8
USER yukirito
EXPOSE 8080
ENTRYPOINT ["java", "-Xmx96M", "-XX:+UseSerialGC", "-jar", "panel.jar"]
