package io.mateu.sample1.app.patterns;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class RoomsCrudUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return RoomsCrud.class;
    }

}

