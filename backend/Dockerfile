# Multi-stage build for ASTROCODE Spring Boot Backend
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /app

COPY pom.xml .
RUN mvn -B dependency:go-offline
COPY src ./src
RUN mvn -B -DskipTests clean package

FROM eclipse-temurin:21-jre
WORKDIR /app

COPY src/main/resources/certs/supabase-prod-ca-2021.crt /tmp/supabase-prod-ca-2021.crt
RUN keytool -importcert -noprompt -trustcacerts \
      -alias supabase-root-2021 \
      -file /tmp/supabase-prod-ca-2021.crt \
      -keystore "$JAVA_HOME/lib/security/cacerts" \
      -storepass changeit \
    && rm -f /tmp/supabase-prod-ca-2021.crt \
    && groupadd -r devsync \
    && useradd -r -g devsync devsync
USER devsync:devsync

COPY --from=builder /app/target/*.jar app.jar

EXPOSE 8080
ENTRYPOINT ["sh", "-c", "exec java -XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -Dserver.port=${PORT:-8080} -jar app.jar"]
