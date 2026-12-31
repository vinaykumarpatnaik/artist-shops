package com.vinaykumarpatnaik.shops.gallery;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties(GallerySettings.class)
public class GalleryApp {
  public static void main(String[] args) { SpringApplication.run(GalleryApp.class, args); }
}
