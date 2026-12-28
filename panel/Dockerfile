# O painel, separado do daemon: atualizar um não derruba os servidores. Veja docker-compose.painel.yml.
FROM node:24-slim AS page
WORKDIR /page
COPY panel/web/package.json panel/web/package-lock.json ./
# os pacotes ficam guardados entre um deploy e outro
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY panel/web .
RUN npm test && npm run build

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
