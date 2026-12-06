package io.mateu.sample1.app.drawerconstraints;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class DrawerConstraintsCrudUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return DrawerConstraintsCrud.class;
    }

}

