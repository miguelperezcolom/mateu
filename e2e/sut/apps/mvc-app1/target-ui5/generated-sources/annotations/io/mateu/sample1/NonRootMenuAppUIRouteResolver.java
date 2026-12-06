package io.mateu.sample1;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class NonRootMenuAppUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return NonRootMenuApp.class;
    }

}

