package io.mateu.sample1.shell;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class ShellSectionsAppUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return ShellSectionsApp.class;
    }

}

