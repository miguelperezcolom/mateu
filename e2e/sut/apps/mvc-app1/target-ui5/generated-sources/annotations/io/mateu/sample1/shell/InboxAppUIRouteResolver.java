package io.mateu.sample1.shell;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class InboxAppUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return InboxApp.class;
    }

}

