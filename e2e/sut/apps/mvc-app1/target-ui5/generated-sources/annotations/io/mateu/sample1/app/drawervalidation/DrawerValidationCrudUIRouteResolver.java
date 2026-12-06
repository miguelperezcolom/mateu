package io.mateu.sample1.app.drawervalidation;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class DrawerValidationCrudUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return DrawerValidationCrud.class;
    }

}

