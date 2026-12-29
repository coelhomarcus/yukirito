# The daemon and the servers inside it, with the Javas of each age of Minecraft. See docker-compose.daemon.yml.
FROM eclipse-temurin:25-jdk AS build
RUN apt-get update && apt-get install -y --no-install-recommends curl unzip && rm -rf /var/lib/apt/lists/*
WORKDIR /yukirito
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY panel/pom.xml panel/pom.xml
COPY daemon daemon
COPY examples examples
# the packages are kept between one deploy and the next
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -ntp -q package -pl daemon

FROM eclipse-temurin:8-jre AS java8
FROM eclipse-temurin:17-jre AS java17
FROM eclipse-temurin:21-jre AS java21

FROM eclipse-temurin:25-jre
COPY --from=java8 /opt/java/openjdk /opt/java/8
COPY --from=java17 /opt/java/openjdk /opt/java/17
COPY --from=java21 /opt/java/openjdk /opt/java/21
# without this each server doesn't become a user of its own, so the image isn't even built
RUN test -x /usr/bin/setpriv
WORKDIR /yukirito
COPY --from=build /yukirito/daemon/target/daemon.jar .
ENV DATA=/data DAEMON_HOST=0.0.0.0 LANG=C.UTF-8
VOLUME /data
EXPOSE 8090
# root only in the daemon: it is what hands each server to a user without any privilege
ENTRYPOINT ["java", "-Xmx128M", "-XX:+UseSerialGC", "-jar", "daemon.jar"]
