package io.mateu.sample1.actions;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class AutoSaveLabUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return AutoSaveLab.class;
    }

}

