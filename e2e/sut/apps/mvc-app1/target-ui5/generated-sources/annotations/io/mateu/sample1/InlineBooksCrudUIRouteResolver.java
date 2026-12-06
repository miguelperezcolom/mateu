package io.mateu.sample1;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class InlineBooksCrudUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return InlineBooksCrud.class;
    }

}

