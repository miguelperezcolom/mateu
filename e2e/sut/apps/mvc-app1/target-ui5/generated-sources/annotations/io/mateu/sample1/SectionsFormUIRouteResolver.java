package io.mateu.sample1;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class SectionsFormUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return SectionsForm.class;
    }

}

