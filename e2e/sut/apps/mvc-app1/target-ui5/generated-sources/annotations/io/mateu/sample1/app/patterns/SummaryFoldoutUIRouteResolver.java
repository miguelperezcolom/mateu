package io.mateu.sample1.app.patterns;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class SummaryFoldoutUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return SummaryFoldout.class;
    }

}

