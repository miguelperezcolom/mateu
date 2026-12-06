package io.mateu.sample1.app.journeys;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class JStockCrudUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return JStockCrud.class;
    }

}

