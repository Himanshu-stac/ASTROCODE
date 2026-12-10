package com.devsync;

import com.devsync.common.config.PostgresTlsInitializer;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@ConfigurationPropertiesScan
@EnableAsync
@EnableScheduling
public class DevSyncApplication {

    public static void main(String[] args) {
        PostgresTlsInitializer.initialize();
        SpringApplication.run(DevSyncApplication.class, args);
    }
}
