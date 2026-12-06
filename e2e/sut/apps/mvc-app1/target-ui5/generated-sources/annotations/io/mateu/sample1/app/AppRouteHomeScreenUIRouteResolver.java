package io.mateu.sample1.app;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class AppRouteHomeScreenUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return AppRouteHomeScreen.class;
    }

}

