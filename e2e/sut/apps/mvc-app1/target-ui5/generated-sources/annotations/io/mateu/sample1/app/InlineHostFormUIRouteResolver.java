package io.mateu.sample1.app;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class InlineHostFormUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return InlineHostForm.class;
    }

}

