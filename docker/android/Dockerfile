FROM gradle:8.7-jdk17

USER root
ARG ANDROID_CMDLINE_TOOLS_REVISION=11076708
ENV ANDROID_HOME=/opt/android-sdk
ENV ANDROID_SDK_ROOT=/opt/android-sdk
ENV GRADLE_USER_HOME=/opt/appforge-gradle-seed
ENV PATH=${ANDROID_HOME}/cmdline-tools/latest/bin:${ANDROID_HOME}/platform-tools:${PATH}

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl unzip \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p "${ANDROID_HOME}/cmdline-tools" "${GRADLE_USER_HOME}" \
    && curl -fsSL "https://dl.google.com/android/repository/commandlinetools-linux-${ANDROID_CMDLINE_TOOLS_REVISION}_latest.zip" -o /tmp/android-command-line-tools.zip \
    && unzip -q /tmp/android-command-line-tools.zip -d /tmp/android-command-line-tools \
    && mv /tmp/android-command-line-tools/cmdline-tools "${ANDROID_HOME}/cmdline-tools/latest" \
    && rm -rf /tmp/android-command-line-tools /tmp/android-command-line-tools.zip

RUN yes | sdkmanager --licenses >/dev/null \
    && sdkmanager "platform-tools" "platforms;android-35" "build-tools;34.0.0" "build-tools;35.0.0"

COPY smoke /opt/appforge-android-smoke
RUN cd /opt/appforge-android-smoke \
    && gradle wrapper --gradle-version 8.7 \
    && ./gradlew --no-daemon --stacktrace assembleDebug \
    && gradle --offline --no-daemon --stacktrace assembleDebug \
    && test -s app/build/outputs/apk/debug/app-debug.apk \
    && printf "seed-ready\n" > "${GRADLE_USER_HOME}/.appforge-seed-ready"

LABEL org.opencontainers.image.title="AppForge Android Build Sandbox"
LABEL org.opencontainers.image.description="Pinned Android SDK 35, JDK 17, Gradle 8.7 and prewarmed AGP 8.6.1 cache"
