package io.mateu.sample1.pages;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class HotelDirectoryUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return HotelDirectory.class;
    }

}

