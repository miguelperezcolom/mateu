package io.mateu.sample1.app.journeys;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class JRolesPageUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return JRolesPage.class;
    }

}

