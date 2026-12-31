package com.vinaykumarpatnaik.shops.orders;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties(OrderSettings.class)
public class OrdersApp {
  public static void main(String[] args) { SpringApplication.run(OrdersApp.class, args); }
}
