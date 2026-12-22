# A Mateu backend (Spring Boot, Quarkus, Micronaut… any runnable jar) as a small JVM image, run as a
# non-root user. Build the jar first (`mvn -B -ntp clean package -DskipTests`), then, from the project:
#   docker build -f Dockerfile -t registry.example.com/acme/my-mateu-app:2026.12.22 .
# For a Hetzner x86 VM (cx/cpx/ccx) build on an Apple Silicon Mac with `docker buildx build --platform linux/amd64`;
# for an Arm VM (cax) build linux/arm64.
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S app && adduser -S -G app -u 10001 app
WORKDIR /opt/app
# The one runnable jar in target/ (name it with JAR= when there are several).
ARG JAR=target/*.jar
COPY --chown=app:app ${JAR} app.jar
ENV SERVER_PORT=8080
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
