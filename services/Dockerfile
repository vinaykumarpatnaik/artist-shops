# syntax=docker/dockerfile:1
# Both services are built from this file: --build-arg SERVICE=gallery or orders. The build context is the root of the repository.
FROM maven:3.9-eclipse-temurin-21 AS build
ARG SERVICE
WORKDIR /src
COPY pom.xml ./
COPY contract contract
COPY services services
# Tests need a database, so they run in the checks and not here.
RUN --mount=type=cache,target=/root/.m2 mvn -q -B -ntp -pl services/${SERVICE} -am package -DskipTests \
 && java -Djarmode=tools -jar services/${SERVICE}/target/${SERVICE}.jar extract --layers --launcher --destination /layers

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app app
WORKDIR /app
# Libraries change rarely and the app often, so a new version only moves the last layer.
COPY --from=build /layers/dependencies/ ./
COPY --from=build /layers/spring-boot-loader/ ./
COPY --from=build /layers/snapshot-dependencies/ ./
COPY --from=build /layers/application/ ./
USER 10001:10001
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --start-interval=2s --retries=6 CMD wget -qO /dev/null "http://127.0.0.1:${PORT:?}/actuator/health"
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
