package io.mateu.sample1;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class MenuAppUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return MenuApp.class;
    }

}

