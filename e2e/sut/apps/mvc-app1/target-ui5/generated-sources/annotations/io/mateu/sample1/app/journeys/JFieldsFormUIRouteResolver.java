package io.mateu.sample1.app.journeys;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class JFieldsFormUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return JFieldsForm.class;
    }

}

