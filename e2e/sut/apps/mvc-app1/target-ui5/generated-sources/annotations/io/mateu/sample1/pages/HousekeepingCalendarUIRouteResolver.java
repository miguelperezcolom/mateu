package io.mateu.sample1.pages;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class HousekeepingCalendarUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return HousekeepingCalendar.class;
    }

}

