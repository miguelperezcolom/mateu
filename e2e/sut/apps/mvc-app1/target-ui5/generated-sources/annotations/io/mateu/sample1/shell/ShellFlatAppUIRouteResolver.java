package io.mateu.sample1.shell;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class ShellFlatAppUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return ShellFlatApp.class;
    }

}

