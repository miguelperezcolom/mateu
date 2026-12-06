package io.mateu.sample1.pages;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class SalesDashboardUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return SalesDashboard.class;
    }

}

