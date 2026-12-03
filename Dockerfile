# Stage 1: Build the application
# Use Maven with Java 17 for the build environment
FROM maven:3.8.5-openjdk-17-slim AS build
WORKDIR /app

# Copy the pom.xml and source code
COPY pom.xml .
COPY src ./src

# Build the application, skipping tests for speed during deployment
RUN mvn clean package -DskipTests

# Stage 2: Create the runtime image
# Use a lightweight OpenJDK 17 runtime
FROM openjdk:17-jdk-slim
WORKDIR /app

# Copy the built JAR file from the build stage
# Note: Ensure the JAR name matches your pom.xml (financeapp-0.0.1-SNAPSHOT.jar)
COPY --from=build /app/target/financeapp-0.0.1-SNAPSHOT.jar app.jar

# Expose the port your Spring Boot app runs on
EXPOSE 8080

# Run the application
ENTRYPOINT ["java", "-jar", "app.jar"]