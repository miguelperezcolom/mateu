package com.example.roles;

import io.mateu.uidl.annotations.EyesOnly;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.TYPE)
@EyesOnly(roles = "admin")
public @interface AdminPage {}
